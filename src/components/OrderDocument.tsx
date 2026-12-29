import {
  ISalesOrder,
  lineAmount,
  orderSubtotal,
  orderPackingFee,
  orderDeliveryFee,
  orderTotal,
  unpaidAmount,
  formatMoney,
  moneyToChinese,
  getFooterNote,
} from '@/data/salesOrder';

interface OrderDocumentProps {
  order: ISalesOrder;
}

export default function OrderDocument({ order }: OrderDocumentProps) {
  const subtotal = orderSubtotal(order);
  const packing = orderPackingFee(order);
  const delivery = orderDeliveryFee(order);
  const total = orderTotal(order);
  const unpaid = unpaidAmount(order);

  return (
    <div className="print-area bg-white text-[#1e3a5f]">
      {/* 表头 */}
      <div className="border-b-2 border-primary pb-2 mb-4 text-center">
        <h2 className="text-2xl font-bold tracking-widest">销 售 单</h2>
      </div>

      {/* 客户信息 */}
      <div className="mb-4 grid grid-cols-1 gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
        <div className="flex">
          <span className="text-[#1e3a5f] w-20 shrink-0">客户名称</span>
          <span className="font-medium">{order.customerName || '—'}</span>
        </div>
        <div className="flex">
          <span className="text-[#1e3a5f] w-20 shrink-0">联系电话</span>
          <span>{order.phone || '—'}</span>
        </div>
        <div className="flex sm:col-span-2">
          <span className="text-[#1e3a5f] w-20 shrink-0">单号</span>
          <span>{order.no}</span>
        </div>
        <div className="flex sm:col-span-2">
          <span className="text-[#1e3a5f] w-20 shrink-0">日期</span>
          <span>{order.date}</span>
        </div>
      </div>

      {/* 产品明细 */}
      <div className="hidden overflow-x-auto sm:block print:block">
      <table className="min-w-[700px] w-full border-collapse text-sm">
        <thead>
          <tr className="bg-muted">
            <th className="border px-2 py-1.5 text-left font-medium whitespace-nowrap">产品编号</th>
            <th className="border px-2 py-1.5 text-left font-medium">名称</th>
            <th className="border px-2 py-1.5 text-left font-medium">颜色</th>
            <th className="border px-2 py-1.5 text-left font-medium">规格型号</th>
            <th className="border px-2 py-1.5 text-left font-medium">单位</th>
            <th className="border px-2 py-1.5 text-right font-medium">数量</th>
            <th className="border px-2 py-1.5 text-right font-medium">单价</th>
            <th className="border px-2 py-1.5 text-right font-medium">金额（元）</th>
            <th className="border px-2 py-1.5 text-left font-medium">备注</th>
          </tr>
        </thead>
        <tbody>
          {order.lines.map((line, idx) => (
            <tr key={line.id}>
              <td className="border px-2 py-1.5 whitespace-nowrap">{line.code || ''}</td>
              <td className="border px-2 py-1.5">{line.name}</td>
              <td className="border px-2 py-1.5">{line.color}</td>
              <td className="border px-2 py-1.5">{line.spec}</td>
              <td className="border px-2 py-1.5">{line.unit}</td>
              <td className="border px-2 py-1.5 text-right">{line.qty}</td>
              <td className="border px-2 py-1.5 text-right">{formatMoney(line.price)}</td>
              <td className="border px-2 py-1.5 text-right">{formatMoney(lineAmount(line))}</td>
              <td className="border px-2 py-1.5">{line.remark}</td>
            </tr>
          ))}
        </tbody>
      </table>
      </div>

      <div className="space-y-2 text-sm sm:hidden print:hidden">
        {order.lines.map((line) => (
          <div key={line.id} className="rounded-md border p-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="break-words font-semibold">{line.name}</p>
                <p className="mt-0.5 break-words text-xs text-muted-foreground">
                  {[line.color, line.spec].filter(Boolean).join(' · ') || '—'}
                </p>
              </div>
              <span className="shrink-0 font-semibold text-primary">{formatMoney(lineAmount(line))} 元</span>
            </div>
            <div className="mt-2 grid grid-cols-3 gap-2 border-t pt-2 text-xs">
              <div>
                <p className="text-muted-foreground">数量</p>
                <p className="font-medium">{line.qty} {line.unit}</p>
              </div>
              <div>
                <p className="text-muted-foreground">单价</p>
                <p className="font-medium">{formatMoney(line.price)} 元</p>
              </div>
              {line.code && (
                <div>
                  <p className="text-muted-foreground">产品编号</p>
                  <p className="break-words font-medium">{line.code}</p>
                </div>
              )}
            </div>
            {line.remark && <p className="mt-2 break-words border-t pt-2 text-xs">备注：{line.remark}</p>}
          </div>
        ))}
      </div>

      {/* 金额汇总 */}
      <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1 text-sm">
          <div className="flex">
            <span className="text-[#1e3a5f] w-20 shrink-0">产品合计</span>
            <span className="font-medium">{formatMoney(subtotal)} 元</span>
          </div>
          <div className="flex">
            <span className="text-[#1e3a5f] w-20 shrink-0">打包费</span>
            <span className="font-medium">{formatMoney(packing)} 元</span>
          </div>
          <div className="flex">
            <span className="text-[#1e3a5f] w-20 shrink-0">配送费</span>
            <span className="font-medium">{formatMoney(delivery)} 元</span>
          </div>
        </div>
        <div className="break-words sm:text-right">
          <div className="text-sm text-[#1e3a5f]">
            总金额（小写）<span className="ml-2 text-lg font-bold text-[#1e3a5f]">{formatMoney(total)}</span> 元
          </div>
          <div className="text-sm text-[#1e3a5f] mt-1">
            总金额（大写）<span className="ml-2 font-medium text-[#1e3a5f]">{moneyToChinese(total)}</span>
          </div>
        </div>
      </div>

      {/* 付款信息 */}
      <div className="mt-4 grid grid-cols-1 gap-y-1 border-t pt-3 text-sm sm:grid-cols-2">
        <div className="flex">
          <span className="text-[#1e3a5f] w-24 shrink-0">已付订金</span>
          <span className="font-medium">{formatMoney(order.deposit || 0)} 元</span>
        </div>
        <div className="flex">
          <span className="text-[#1e3a5f] w-24 shrink-0">未付金额</span>
          <span className="font-medium text-[#1e3a5f]">{formatMoney(unpaid)} 元</span>
        </div>
        <div className="flex sm:col-span-2">
          <span className="text-[#1e3a5f] w-24 shrink-0">说明</span>
          <span>{order.note || '—'}</span>
        </div>
        <div className="flex sm:col-span-2">
          <span className="text-[#1e3a5f] w-24 shrink-0">客户联系地址</span>
          <span className="break-words">{order.address || '—'}</span>
        </div>
      </div>

      {/* 底部条款（可编辑） */}
      {getFooterNote().trim() && (
        <div className="mt-5 border-t pt-3 text-xs text-[#1e3a5f] space-y-1">
          {getFooterNote()
            .split('\n')
            .map((line, i) => (line.trim() ? <p key={i}>备注：{line.trim()}</p> : null))}
        </div>
      )}
    </div>
  );
}
