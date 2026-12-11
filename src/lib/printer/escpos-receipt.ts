import { ReceiptPayload } from './types';

export function buildEscPosReceipt(receipt: ReceiptPayload): string {
  const ESC = '\x1B';
  const GS = '\x1D';
  const LINE_WIDTH = 42; // 72mm printable width on 80mm thermal roll
  const divider = '-'.repeat(LINE_WIDTH) + '\n';

  const padRow = (left: string, right: string) => {
    const spaces = Math.max(1, LINE_WIDTH - left.length - right.length);
    return left + ' '.repeat(spaces) + right + '\n';
  };

  const lines: string[] = [
    `${ESC}@`,                 // Reset printer
    `${ESC}a\x01`,             // Center align
    `${ESC}!\x18`,             // Bold + Double height
    `${receipt.shopName || 'HEENAL SPORTS'}\n`,
    `${ESC}!\x00`,             // Normal font
    `${receipt.address || 'Udaipur, Rajasthan'}\n`,
    receipt.phone ? `Ph: ${receipt.phone}\n` : '',
    receipt.gstin ? `GSTIN: ${receipt.gstin}\n` : '',
    divider,
    `${ESC}a\x00`,             // Left align
    padRow(`Bill: ${receipt.invoiceNo}`, `Date: ${receipt.date}`),
    divider,
    // Item (20) + Qty (4) + Rate (8) + Amt (10) = 42 chars
    'Item                 Qty    Rate       Amt\n',
    divider,
  ];

  for (const item of receipt.items) {
    const name = item.name.slice(0, 20).padEnd(20, ' ');
    const qty = String(item.qty).padStart(4, ' ');
    const rate = item.price.toFixed(2).padStart(8, ' ');
    const amt = (item.lineTotal ?? item.qty * item.price).toFixed(2).padStart(10, ' ');
    lines.push(`${name}${qty}${rate}${amt}\n`);
  }

  lines.push(divider);

  if (receipt.discount && receipt.discount > 0) {
    lines.push(padRow('Discount:', `- Rs. ${receipt.discount.toFixed(2)}`));
  }

  lines.push(
    `${ESC}!\x18`,             // Bold + Double height
    padRow('TOTAL:', `Rs. ${receipt.grandTotal.toFixed(2)}`),
    `${ESC}!\x00`,
    divider,
    `${ESC}a\x01`,             // Center align
    'Thank you! Visit Again\n\n\n',
    `${GS}V\x41\x03`          // Feed & Partial Cut
  );

  return lines.join('');
}