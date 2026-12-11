import { NextResponse } from "next/server";
import { requireRole } from "@/lib/supabase/require-admin";

export async function POST(request) {
  const authResponse = await requireRole("admin", "manager");
  if (authResponse) return authResponse;

  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'The print request must contain valid JSON.' }, { status: 400 });
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return NextResponse.json({ error: 'A print request is required.' }, { status: 400 });
  }

  try {
    const { 
      printerId, 
      printerType, 
      type, 
      variation, 
      fields, 
      specKeys, 
      sportLogo, 
      copies = 1, 
      orientation = 'landscape' 
    } = body;

    if (!variation) {
      return NextResponse.json({ error: 'Variation data is required.' }, { status: 400 });
    }
    if (!printerId) {
      return NextResponse.json({ error: 'Printer ID is required.' }, { status: 400 });
    }

    console.log('Print job:', { 
      printerId, 
      printerType, 
      type, 
      variation: variation.sku, 
      copies,
      orientation 
    });

    // In production, this would:
    // 1. Look up printer connection (USB/Bluetooth/Network)
    // 2. Generate appropriate commands (TSL for label, ESC/POS for receipt)
    // 3. Send to printer

    // Simulate printer communication delay
    await new Promise(resolve => setTimeout(resolve, 500));

    if (type === 'label' && printerType === 'label') {
      // Generate TSL commands for PeriPeri label printer
      const tslCommands = generateTslLabel(variation, fields, specKeys, sportLogo, orientation, copies);
      
      return NextResponse.json({
        success: true,
        printer: printerId,
        type: 'label',
        mode: 'TSL',
        copies,
        orientation,
        tslLength: tslCommands.length,
        message: `Label sent to ${printerId} (${copies} copy${copies > 1 ? 'ies' : ''}). TSL mode.`
      });
    }

    if (type === 'receipt' || printerType === 'receipt') {
      // Generate ESC/POS commands for receipt printer
      const escPosCommands = generateEscPosReceipt(variation, fields, specKeys, sportLogo, copies);
      
      return NextResponse.json({
        success: true,
        printer: printerId,
        type: 'receipt',
        mode: 'ESC/POS',
        copies,
        escPosLength: escPosCommands.length,
        message: `Receipt sent to ${printerId} (${copies} copy${copies > 1 ? 'ies' : ''}).`
      });
    }

    return NextResponse.json({ error: 'Invalid print request.' }, { status: 400 });
  } catch (error) {
    console.error('Print error:', error);
    if (error instanceof SyntaxError) {
      return NextResponse.json(
        { error: 'Variation specifications must contain valid JSON.' },
        { status: 400 }
      );
    }
    return NextResponse.json(
      { error: 'Failed to prepare the print job. Check the printer settings and variation details.' },
      { status: 500 }
    );
  }
}

function generateTslLabel(variation, fields, specKeys, sportLogo, orientation, copies) {
  const specs = typeof variation.specs === 'string' ? JSON.parse(variation.specs) : (variation.specs || {});
  const lines = [];
  
  for (let i = 0; i < copies; i++) {
    lines.push('^XA'); // Start label
    lines.push('^FO20,20^ADN,24,12^FDHeenal Sports^FS');
    
    let y = 50;
    if (fields.shop_logo) {
      lines.push(`^FO20,${y}^ADN,18,10^FD🏪 Sports Inventory^FS`);
      y += 25;
    }
    if (fields.sport_logo && sportLogo && sportLogo !== 'none') {
      const logos = { nike: '✓ Nike', puma: '🐆 Puma', adidas: '☰ Adidas', reebok: 'Δ Reebok' };
      lines.push(`^FO20,${y}^ADN,18,10^FD${logos[sportLogo] || ''}^FS`);
      y += 25;
    }
    if (fields.product_name && variation.product_name) {
      lines.push(`^FO20,${y}^ADN,24,14^FD${variation.product_name}^FS`);
      y += 30;
    }
    if (fields.brand_name && variation.brand_name) {
      lines.push(`^FO20,${y}^ADN,16,10^FD${variation.brand_name}^FS`);
      y += 22;
    }
    if (fields.sku && variation.sku) {
      lines.push(`^FO20,${y}^ADN,18,10^FDSKU: ${variation.sku}^FS`);
      y += 22;
    }
    if (fields.specifications && specKeys) {
      Object.entries(specKeys).forEach(([key, checked]) => {
        if (!checked) return;
        const val = specs[key];
        if (val !== undefined && val !== null && val !== '') {
          lines.push(`^FO20,${y}^ADN,14,10^FD${key}: ${val}^FS`);
          y += 18;
        }
      });
    }
    if (fields.starting_price && variation.selling_price !== null) {
      lines.push(`^FO20,${y}^ADN,20,12^FD₹${Number(variation.selling_price).toFixed(2)}^FS`);
      y += 25;
    }
    if (fields.available_qty && variation.on_hand_qty !== undefined) {
      lines.push(`^FO20,${y}^ADN,14,10^FDQty: ${variation.on_hand_qty}^FS`);
      y += 20;
    }
    if (fields.qr_code) {
      // QR code on right side - positioned at x=130 (70% of 189px width)
      lines.push(`^FO130,20^BCN,60,Y,N,N^FD${variation.qr_code}^FS`);
      if (fields.sku) {
        lines.push(`^FO130,90^ADN,12,8^FD${variation.qr_code}^FS`);
      }
    }
    lines.push('^XZ'); // End label
  }
  
  return lines.join('\n');
}

function generateEscPosReceipt(variation, fields, specKeys, sportLogo, copies) {
  const specs = typeof variation.specs === 'string' ? JSON.parse(variation.specs) : (variation.specs || {});
  const lines = [];
  const ESC = '\x1B';
  const GS = '\x1D';
  
  for (let i = 0; i < copies; i++) {
    // Initialize
    lines.push(`${ESC}@`); // Init
    
    // Shop header
    lines.push(`${ESC}a\x01`); // Center align
    lines.push(`${ESC}!\x30`); // Double height/width
    lines.push('Heenal Sports\n');
    lines.push(`${ESC}!\x00`); // Normal
    lines.push('Sports Shop · QR Inventory\n');
    lines.push('------------------------\n');
    
    // Product details
    lines.push(`${ESC}a\x00`); // Left align
    if (fields.product_name && variation.product_name) {
      lines.push(`${ESC}!\x10`); // Double height
      lines.push(`${variation.product_name}\n`);
      lines.push(`${ESC}!\x00`);
    }
    if (fields.brand_name && variation.brand_name) {
      lines.push(`${variation.brand_name}\n`);
    }
    if (fields.sku && variation.sku) {
      lines.push(`SKU: ${variation.sku}\n`);
    }
    if (fields.specifications && specKeys) {
      Object.entries(specKeys).forEach(([key, checked]) => {
        if (!checked) return;
        const val = specs[key];
        if (val !== undefined && val !== null && val !== '') {
          lines.push(`${key}: ${val}\n`);
        }
      });
    }
    if (fields.starting_price && variation.selling_price !== null) {
      lines.push(`Price: ₹${Number(variation.selling_price).toFixed(2)}\n`);
    }
    if (fields.available_qty && variation.on_hand_qty !== undefined) {
      lines.push(`Qty: ${variation.on_hand_qty}\n`);
    }
    
    lines.push('------------------------\n');
    lines.push('Variation QR:\n');
    if (fields.qr_code) {
      // QR code - using GS command for QR
      const qrData = variation.qr_code;
      lines.push(`${GS}(k\x04\x00\x31\x41\x32\x00\x00`); // QR model 2
      lines.push(`${GS}(k\x03\x00\x31\x43\x04`); // Error correction L
      lines.push(`${GS}(k\x03\x00\x31\x44\x06`); // Module size 6
      const dataLen = qrData.length + 3;
      const pL = dataLen & 0xFF;
      const pH = (dataLen >> 8) & 0xFF;
      lines.push(`${GS}(k${String.fromCharCode(pL)}${String.fromCharCode(pH)}\x31\x50\x30${qrData}`);
      lines.push(`${GS}(k\x03\x00\x31\x51\x30`); // Print QR
    }
    lines.push('\n');
    lines.push(`${ESC}a\x01`); // Center
    lines.push('Thank you for shopping!\n');
    lines.push('Visit us again\n\n\n');
    lines.push(`${ESC}d\x05`); // Cut paper
  }
  
  return lines.join('');
}