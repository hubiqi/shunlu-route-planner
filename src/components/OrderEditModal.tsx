import { useState } from 'react';
import { MapPin, Pencil, Trash2, TriangleAlert } from 'lucide-react';
import type { Order } from '../types';
import { Modal } from './Modal';
import { buildFullAddress } from '../lib/address';
import { coordSourceLabel } from '../lib/labels';

interface OrderEditModalProps {
  order: Order;
  onClose: () => void;
  onSave: (next: Order) => void;
  onDelete: (uid: string) => void;
}

export function OrderEditModal({ order, onClose, onSave, onDelete }: OrderEditModalProps) {
  const [form, setForm] = useState({
    recipient: order.recipient,
    phone: order.phone,
    province: order.province,
    city: order.city,
    district: order.district,
    street: order.street,
    address: order.address,
    volume: String(order.volume),
    packages: String(order.packages),
    appointmentDate: order.appointmentDate,
    installDate: order.installDate,
    installer: order.installer,
    installerPhone: order.installerPhone,
    products: order.products,
    remark: order.remark,
  });
  const [error, setError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  const set = (k: keyof typeof form, v: string) => {
    setForm((f) => ({ ...f, [k]: v }));
    if (error) setError('');
  };

  const addrChanged =
    form.province.trim() !== order.province ||
    form.city.trim() !== order.city ||
    form.district.trim() !== order.district ||
    form.street.trim() !== order.street ||
    form.address.trim() !== order.address;

  const submit = () => {
    const recipient = form.recipient.trim();
    const address = form.address.trim();
    const vol = parseFloat(form.volume);
    if (!recipient) {
      setError('请填写收货人');
      return;
    }
    if (!address) {
      setError('请填写详细地址');
      return;
    }
    if (!Number.isFinite(vol) || vol < 0) {
      setError('体积必须是大于等于 0 的数字');
      return;
    }
    const pkgs = Number(form.packages);
    const next: Order = {
      ...order,
      recipient,
      phone: form.phone.trim(),
      province: form.province.trim(),
      city: form.city.trim(),
      district: form.district.trim(),
      street: form.street.trim(),
      address,
      volume: Math.round(vol * 1000) / 1000,
      packages: Number.isFinite(pkgs) ? Math.max(0, Math.round(pkgs)) : 0,
      appointmentDate: form.appointmentDate,
      installDate: form.installDate,
      installer: form.installer.trim(),
      installerPhone: form.installerPhone.trim(),
      products: form.products.trim(),
      remark: form.remark.trim(),
    };
    if (addrChanged) {
      next.lng = undefined;
      next.lat = undefined;
      next.coordSource = 'unset';
      next.geoStatus = 'none';
      next.geoLevel = undefined;
      next.geoLabel = undefined;
      next.geoError = undefined;
    }
    onSave(next);
  };

  const hasCoords = typeof order.lng === 'number' && typeof order.lat === 'number';

  return (
    <Modal
      title={`编辑订单 ${order.orderNo}`}
      subtitle="修改收货信息后，需重新规划以应用到路线与装车单"
      icon={<Pencil size={17} />}
      onClose={onClose}
      size="lg"
      footer={
        <div className="edit-foot">
          {confirmDelete ? (
            <div className="delete-confirm">
              <span>确认删除该订单？</span>
              <button type="button" className="btn btn-danger btn-sm" onClick={() => onDelete(order.uid)}>
                确认删除
              </button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setConfirmDelete(false)}>
                取消
              </button>
            </div>
          ) : (
            <button type="button" className="btn btn-ghost btn-sm btn-danger-text" onClick={() => setConfirmDelete(true)}>
              <Trash2 size={14} />
              删除订单
            </button>
          )}
          <div className="edit-foot-right">
            <button type="button" className="btn btn-ghost" onClick={onClose}>
              取消
            </button>
            <button type="button" className="btn btn-primary" onClick={submit}>
              保存修改
            </button>
          </div>
        </div>
      }
    >
      {error && (
        <div className="form-error">
          <TriangleAlert size={15} />
          {error}
        </div>
      )}

      <div className="geo-current">
        <MapPin size={15} />
        <div>
          <span className={`geo-badge ${order.geoStatus === 'failed' ? 'is-failed' : order.coordSource === 'demo' ? 'is-demo' : hasCoords ? 'is-ok' : 'is-none'}`}>
            <i />
            {order.geoStatus === 'failed' ? '定位失败' : coordSourceLabel(order.coordSource)}
          </span>
          <span className="geo-current-text">
            {order.geoStatus === 'failed'
              ? order.geoError || '该地址上次未能定位，重新规划时会重试'
              : hasCoords
                ? `坐标 ${order.lng!.toFixed(5)}, ${order.lat!.toFixed(5)}${order.geoLevel ? ` · ${order.geoLevel}` : ''}${order.geoLabel ? ` · ${order.geoLabel}` : ''}`
                : '尚未定位，保存后重新规划时会自动定位'}
          </span>
        </div>
      </div>

      {addrChanged && (
        <div className="callout callout-blue edit-callout">
          <MapPin size={15} />
          <span>
            地址已变更：保存后将清除该订单原有坐标，重新规划时按新地址重新定位。
            <em>新地址预览：{buildFullAddress({ ...order, ...form })}</em>
          </span>
        </div>
      )}

      <div className="form-grid">
        <div className="field">
          <label className="field-label" htmlFor="edit-recipient">
            收货人 <i>*</i>
          </label>
          <input id="edit-recipient" className="input" value={form.recipient} onChange={(e) => set('recipient', e.target.value)} />
        </div>
        <div className="field">
          <label className="field-label" htmlFor="edit-phone">
            联系电话
          </label>
          <input id="edit-phone" className="input" value={form.phone} onChange={(e) => set('phone', e.target.value)} placeholder="手机号或座机" />
        </div>
        <div className="field">
          <label className="field-label" htmlFor="edit-volume">
            体积（m³） <i>*</i>
          </label>
          <input
            id="edit-volume"
            className="input"
            type="number"
            inputMode="decimal"
            min={0}
            step={0.01}
            value={form.volume}
            onChange={(e) => set('volume', e.target.value)}
          />
        </div>
        <div className="field">
          <label className="field-label" htmlFor="edit-packages">
            包件数
          </label>
          <input
            id="edit-packages"
            className="input"
            type="number"
            inputMode="numeric"
            min={0}
            step={1}
            value={form.packages}
            onChange={(e) => set('packages', e.target.value)}
          />
        </div>

        <div className="form-section-title">收货地址</div>
        <div className="field">
          <label className="field-label" htmlFor="edit-province">
            省
          </label>
          <input id="edit-province" className="input" value={form.province} onChange={(e) => set('province', e.target.value)} />
        </div>
        <div className="field">
          <label className="field-label" htmlFor="edit-city">
            市
          </label>
          <input id="edit-city" className="input" value={form.city} onChange={(e) => set('city', e.target.value)} />
        </div>
        <div className="field">
          <label className="field-label" htmlFor="edit-district">
            区 / 县
          </label>
          <input id="edit-district" className="input" value={form.district} onChange={(e) => set('district', e.target.value)} />
        </div>
        <div className="field">
          <label className="field-label" htmlFor="edit-street">
            街道 / 乡镇
          </label>
          <input id="edit-street" className="input" value={form.street} onChange={(e) => set('street', e.target.value)} />
        </div>
        <div className="field field-full">
          <label className="field-label" htmlFor="edit-address">
            详细地址 <i>*</i>
            <span className="field-aux">建议补充小区 / 道路名与门牌号，定位更准确</span>
          </label>
          <textarea id="edit-address" className="input textarea" rows={2} value={form.address} onChange={(e) => set('address', e.target.value)} />
        </div>

        <div className="form-section-title">预约与服务</div>
        <div className="field">
          <label className="field-label" htmlFor="edit-appointment">
            客户预约日期
          </label>
          <input id="edit-appointment" className="input" type="date" value={form.appointmentDate} onChange={(e) => set('appointmentDate', e.target.value)} />
        </div>
        <div className="field">
          <label className="field-label" htmlFor="edit-install-date">
            预计安装日期
          </label>
          <input id="edit-install-date" className="input" type="date" value={form.installDate} onChange={(e) => set('installDate', e.target.value)} />
        </div>
        <div className="field">
          <label className="field-label" htmlFor="edit-installer">
            安装师傅
          </label>
          <input id="edit-installer" className="input" value={form.installer} onChange={(e) => set('installer', e.target.value)} />
        </div>
        <div className="field">
          <label className="field-label" htmlFor="edit-installer-phone">
            安装师傅电话
          </label>
          <input id="edit-installer-phone" className="input" value={form.installerPhone} onChange={(e) => set('installerPhone', e.target.value)} />
        </div>
        <div className="field">
          <label className="field-label" htmlFor="edit-products">
            产品细类
          </label>
          <input id="edit-products" className="input" value={form.products} onChange={(e) => set('products', e.target.value)} />
        </div>
        <div className="field">
          <label className="field-label" htmlFor="edit-remark">
            备注
          </label>
          <input id="edit-remark" className="input" value={form.remark} onChange={(e) => set('remark', e.target.value)} />
        </div>
      </div>
    </Modal>
  );
}
