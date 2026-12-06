import { ReceiptPayload } from '@/lib/printer/types';

export default function ReceiptPreview({ receipt }: { receipt: ReceiptPayload }) {
  return (
    /* 302px CSS width ≈ 80mm thermal paper roll */
    <div
      style={{ width: '302px' }}
      className="bg-white border border-gray-300 p-3 shadow-sm text-black font-mono text-[11px] leading-tight select-none"
    >
      <div className="text-center font-bold text-sm">
        {receipt.shopName || 'HEENAL SPORTS'}
      </div>
      <div className="text-center text-[10px] text-gray-600 mb-2">
        {receipt.address || 'Udaipur, Rajasthan'}
      </div>

      <div className="border-t border-dashed border-gray-400 my-1" />
      <div className="flex justify-between text-[10px]">
        <span>Bill: {receipt.invoiceNo}</span>
        <span>{receipt.date}</span>
      </div>
      <div className="border-t border-dashed border-gray-400 my-1" />

      <div className="flex justify-between font-bold">
        <span className="w-1/2">Item</span>
        <span className="w-1/6 text-right">Qty</span>
        <span className="w-1/6 text-right">Rate</span>
        <span className="w-1/6 text-right">Amt</span>
      </div>
      <div className="border-t border-dashed border-gray-400 my-1" />

      {receipt.items.map((item, idx) => (
        <div key={idx} className="flex justify-between py-0.5">
          <span className="w-1/2 truncate">{item.name}</span>
          <span className="w-1/6 text-right">{item.qty}</span>
          <span className="w-1/6 text-right">{item.price}</span>
          <span className="w-1/6 text-right">{item.qty * item.price}</span>
        </div>
      ))}

      <div className="border-t border-dashed border-gray-400 my-1.5" />
      {receipt.discount && receipt.discount > 0 ? (
        <div className="flex justify-between text-[10px] mb-1">
          <span>Discount</span>
          <span>- Rs. {receipt.discount.toFixed(2)}</span>
        </div>
      ) : null}

      <div className="flex justify-between font-bold text-xs">
        <span>TOTAL</span>
        <span>Rs. {receipt.grandTotal.toFixed(2)}</span>
      </div>
      <div className="border-t border-dashed border-gray-400 my-1.5" />
      <div className="text-center text-[10px] mt-2">Thank you! Visit Again</div>
    </div>
  );
}