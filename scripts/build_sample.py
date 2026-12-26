#!/usr/bin/env python3
"""Build the bundled, ANONYMISED demo dataset from the supplied installation report.

The real report is only read locally at build time and is excluded from git.
Names / phones are replaced with synthetic values, and door numbers are removed.
Demo coordinates are deterministic approximations around each street/town centre.
They are ONLY used for the offline demo; real planning uses AMap geocoding.
"""
import hashlib
import json
import math
import re
import warnings
from collections import Counter
from pathlib import Path

import openpyxl

warnings.filterwarnings("ignore")

ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / "samples" / "安装管理报表20261224155019.xlsx"
OUT = ROOT / "src" / "data" / "sampleData.json"

DEPOT = {
    "name": "德州集货点",
    "address": "山东省德州市德城区抬头寺镇特检路民佳机械有限公司院内",
    "lng": 116.437,
    "lat": 37.397,
}

CENTERS = {
    ("德城区", "长河街道"): (116.375, 37.435),
    ("德城区", "广川街道"): (116.315, 37.455),
    ("德城区", "天衢街道"): (116.320, 37.490),
    ("德城区", "新华街道"): (116.305, 37.420),
    ("德城区", "新湖街道"): (116.295, 37.450),
    ("德城区", "运河街道"): (116.270, 37.435),
    ("德城区", "袁桥镇"): (116.420, 37.450),
    ("德城区", ""): (116.320, 37.445),
    ("陵城区", "安德街道"): (116.560, 37.350),
    ("陵城区", "临齐街道"): (116.605, 37.335),
    ("陵城区", ""): (116.580, 37.340),
    ("禹城市", "市中街道"): (116.640, 36.935),
    ("禹城市", ""): (116.638, 36.934),
    ("乐陵市", "郭家街道"): (117.200, 37.720),
    ("乐陵市", ""): (117.220, 37.730),
    ("临邑县", "邢侗街道"): (116.866, 37.195),
    ("临邑县", "恒源街道"): (116.835, 37.215),
    ("临邑县", ""): (116.860, 37.190),
    ("平原县", "龙门街道"): (116.435, 37.170),
    ("平原县", ""): (116.434, 37.166),
    ("夏津县", "银城街道"): (116.010, 36.950),
    ("夏津县", ""): (116.007, 36.948),
    ("武城县", "广运街道"): (116.080, 37.215),
    ("武城县", ""): (116.078, 37.213),
    ("庆云县", "庆云镇"): (117.385, 37.775),
    ("庆云县", "渤海路街道"): (117.405, 37.790),
    ("庆云县", ""): (117.390, 37.780),
    ("宁津县", "宁城街道"): (116.800, 37.655),
    ("宁津县", "大曹镇"): (116.720, 37.600),
    ("宁津县", ""): (116.800, 37.652),
}

FIELD_MAP = {
    "发货通知单": "id",
    "收货人": "recipient",
    "收件人电话": "phone",
    "省": "province",
    "市": "city",
    "区": "district",
    "街道": "street",
    "详细地址": "address",
    "总体积": "volume",
    "总包件数": "packages",
    "客户预约时间": "appointmentDateRaw",
    "预约时间": "appointmentTime",
    "预计安装时间": "installDateRaw",
    "安装师傅": "installer",
    "安装师傅电话": "installerPhone",
    "线路区域": "lineArea",
    "提货点": "pickupPoint",
    "集货点": "depotName",
    "集货点地址": "depotAddress",
    "集货点电话": "depotPhone",
    "产品细类": "products",
    "发货仓库": "warehouse",
    "业务状态": "status",
    "是否客诉加急": "urgent",
    "回访变更备注": "remark",
    "发货批次": "batch",
}


def s(v):
    if v is None:
        return ""
    return str(v).strip()


def date_part(v):
    if v is None or v == "":
        return ""
    m = re.search(r"(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})", str(v))
    if m:
        return f"{m.group(1)}-{int(m.group(2)):02d}-{int(m.group(3)):02d}"
    return s(v)[:10]


def h32(text):
    return int(hashlib.md5(text.encode("utf-8")).hexdigest()[:8], 16)


def norm_addr(address):
    return re.sub(r"[\s\-—·,，.。、()（）\[\]【】]", "", address)


def demo_point(district, street, address):
    cx, cy = CENTERS.get((district, street)) or CENTERS.get((district, "")) or (116.36, 37.40)
    seed = h32(norm_addr(address))
    angle = (seed % 3600) / 3600 * 2 * math.pi
    r = 0.005 + ((seed >> 12) % 1000) / 1000 * 0.026
    lat = cy + r * math.sin(angle) * 0.82
    lng = cx + r * math.cos(angle)
    return round(lng, 6), round(lat, 6)


def public_address(detail, province, city, district, street, seed_source):
    """Remove door numbers and leading admin names from the real address."""
    d = re.sub(r"【[^】]*】|\[[^\]]*\]|（[^）]*）|\([^)]*\)", "", detail)
    d = re.sub(r"\s+", "", d).strip("-—·,，")
    for token in [province, re.sub(r"[省市]$", "", province), city, re.sub(r"市$", "", city), district, street]:
        if token:
            d = re.sub(r"^" + re.escape(token) + r"[-—·]?", "", d)
    # stop at building / room / distance descriptions
    d = re.split(
        r"\d+\s*[号楼栋单元室层户]|[A-Za-z]\d*\s*[号楼栋单元室]|[一二三四五六七八九十]+\s*[号楼栋单元室]|[A-Za-z]\d*-\d+|\d+-\d+",
        d,
    )[0]
    d = re.sub(r"(附近|对面|北\d+米|南\d+米|东\d+米|西\d+米).*$", "", d)
    d = d.strip("-—·,，.。")
    if not d:
        d = "示例小区"
    # Same community -> same synthetic building label, so the demo keeps realistic multi-order stops.
    seed = h32(norm_addr(d))
    suffix = "ABCDEFGH"[seed % 8] + "栋"
    # Add a synthetic building label for addresses that had building/room detail
    if re.search(r"\d|[一二三四五六七八九十]\s*[号楼栋]|室|单元", detail):
        return f"{d}-{suffix}"
    return d


def main():
    wb = openpyxl.load_workbook(SOURCE, data_only=True)
    ws = wb.active
    rows = list(ws.iter_rows(values_only=True))
    headers = [s(h) for h in rows[0]]
    idx = {h: i for i, h in enumerate(headers)}

    recipient_map = {}
    phone_map = {}
    installer_map = {}
    orders = []

    for row in rows[1:]:
        if not row or not s(row[idx["发货通知单"]]):
            continue
        raw = {field: row[idx[col]] for col, field in FIELD_MAP.items() if col in idx}
        real_id = s(raw.get("id"))
        recipient = s(raw.get("recipient"))
        phone = s(raw.get("phone"))
        installer = s(raw.get("installer"))
        if recipient not in recipient_map:
            recipient_map[recipient] = f"示例客户{len(recipient_map) + 1:02d}"
        if phone not in phone_map:
            phone_map[phone] = f"1380000{len(phone_map) + 1:04d}"
        if installer not in installer_map:
            installer_map[installer] = f"安装组{len(installer_map) + 1:02d}"

        district = s(raw.get("district"))
        street = s(raw.get("street"))
        province = s(raw.get("province"))
        city = s(raw.get("city"))
        real_address = s(raw.get("address"))
        public_detail = public_address(real_address, province, city, district, street, real_id)
        lng, lat = demo_point(district, street, public_detail)
        try:
            volume = round(float(raw.get("volume") or 0), 3)
        except (TypeError, ValueError):
            volume = 0.0
        try:
            packages = int(float(raw.get("packages") or 0))
        except (TypeError, ValueError):
            packages = 0
        orders.append(
            {
                "id": f"SLDEMO{len(orders) + 1:04d}",
                "recipient": recipient_map[recipient],
                "phone": phone_map[phone],
                "province": province,
                "city": city,
                "district": district,
                "street": street,
                "address": public_detail,
                "volume": volume,
                "packages": packages,
                "appointmentDate": date_part(raw.get("appointmentDateRaw")),
                "installDate": date_part(raw.get("installDateRaw")),
                "installer": installer_map[installer],
                "installerPhone": "13800000000",
                "lineArea": s(raw.get("lineArea")),
                "pickupPoint": s(raw.get("pickupPoint")),
                "depotName": s(raw.get("depotName")) or "德州集货点",
                "depotAddress": s(raw.get("depotAddress")),
                "depotPhone": "13800000000",
                "products": s(raw.get("products")),
                "warehouse": s(raw.get("warehouse")),
                "status": s(raw.get("status")),
                "urgent": s(raw.get("urgent")),
                "remark": "示例备注" if s(raw.get("remark")) else "",
                "demoLng": lng,
                "demoLat": lat,
            }
        )

    # Both original depot spellings point at the same site; expose one synthetic depot for the demo.
    depots = [
        {
            "name": "德州集货点",
            "address": DEPOT["address"],
            "phone": "13800000000",
            "count": len(orders),
            "lng": DEPOT["lng"],
            "lat": DEPOT["lat"],
            "source": "demo",
        }
    ]

    data = {
        "sourceFile": "示例数据（已脱敏）",
        "anonymized": True,
        "orders": orders,
        "depots": depots,
        "notice": "内置示例已脱敏，坐标为演示用途；导入真实报表后将使用高德地图定位并计算驾车路线。",
    }
    OUT.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps({"orders": len(orders), "volume": round(sum(o["volume"] for o in orders), 3), "depots": len(depots)}, ensure_ascii=False))


if __name__ == "__main__":
    main()
