let btDevice = null;
let btCharacteristic = null;

async function printBluetoothReceipt(shop, cust, dt, items, total, t) {
  if (items.length === 0) return alert("बिल खाली है / Bill is empty!");

  // चुना हुआ प्रिंटर साइज़ (384px = 2-इंच, 576px = 3-इंच)
  const paperWidth = parseInt(localStorage.getItem('toliyo_paper')) || 384;
  const isLarge = paperWidth === 576;

  try {
    // 1. ब्लूटूथ प्रिंटर से कनेक्ट करें
    if (!btDevice || !btDevice.gatt.connected) {
      btDevice = await navigator.bluetooth.requestDevice({
        acceptAllDevices: true,
        optionalServices: ['000018f0-0000-1000-8000-00805f9b34fb', 'e7810a71-73ae-499d-8c15-faa9aef0c3f2']
      });
      const server = await btDevice.gatt.connect();
      const services = await server.getPrimaryServices();
      for (const service of services) {
        const chars = await service.getCharacteristics();
        for (const c of chars) {
          if (c.properties.write || c.properties.writeWithoutResponse) {
            btCharacteristic = c;
            break;
          }
        }
        if (btCharacteristic) break;
      }
    }

    // 2. कागज़ की चौड़ाई के हिसाब से बिल की इमेज (Canvas) बनाएं
    const itemGap = isLarge ? 54 : 45;
    const height = (isLarge ? 210 : 180) + (items.length * itemGap);
    const canvas = document.createElement('canvas');
    canvas.width = paperWidth;
    canvas.height = height;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, paperWidth, height);
    ctx.fillStyle = '#000000';
    ctx.textAlign = 'center';

    // दुकान का नाम और तारीख
    ctx.font = isLarge ? 'bold 30px sans-serif' : 'bold 24px sans-serif';
    ctx.fillText(shop, paperWidth / 2, isLarge ? 40 : 35);
    ctx.font = isLarge ? '20px sans-serif' : '16px sans-serif';
    ctx.fillText(dt, paperWidth / 2, isLarge ? 72 : 62);
    if (cust) ctx.fillText(`${cust}`, paperWidth / 2, isLarge ? 100 : 85);

    ctx.textAlign = 'left';
    const divider = isLarge ? '---------------------------------------------------------------' : '------------------------------------------';
    ctx.fillText(divider, 5, isLarge ? 125 : 108);

    // आइटम की लिस्ट
    let y = isLarge ? 155 : 135;
    items.forEach((item, idx) => {
      ctx.font = isLarge ? 'bold 22px sans-serif' : 'bold 18px sans-serif';
      ctx.fillText(`${idx + 1}. ${item.name}`, 5, y);
      ctx.font = isLarge ? '20px sans-serif' : '16px sans-serif';
      ctx.fillText(`   ${item.qty} ${item.unit} x ₹${item.rate}`, 5, y + (isLarge ? 25 : 20));
      ctx.textAlign = 'right';
      ctx.fillText(`₹${item.amount}`, paperWidth - 5, y + (isLarge ? 25 : 20));
      ctx.textAlign = 'left';
      y += itemGap;
    });

    ctx.fillText(divider, 5, y);
    y += isLarge ? 36 : 30;
    ctx.font = isLarge ? 'bold 28px sans-serif' : 'bold 22px sans-serif';
    ctx.fillText(`${t.grandTotal}:`, 5, y);
    ctx.textAlign = 'right';
    ctx.fillText(`₹${total}`, paperWidth - 5, y);

    // 3. इमेज को थर्मल प्रिंटर कमांड (ESC/POS Raster) में बदलें
    const imgData = ctx.getImageData(0, 0, paperWidth, height).data;
    const bytesPerRow = paperWidth / 8;
    const rasterData = new Uint8Array(bytesPerRow * height);

    for (let row = 0; row < height; row++) {
      for (let col = 0; col < paperWidth; col++) {
        const idx = (row * paperWidth + col) * 4;
        const avg = (imgData[idx] + imgData[idx + 1] + imgData[idx + 2]) / 3;
        if (avg < 128) {
          rasterData[row * bytesPerRow + (col >> 3)] |= (0x80 >> (col & 7));
        }
      }
    }

    const header = new Uint8Array([0x1B, 0x40, 0x1D, 0x76, 0x30, 0x00, bytesPerRow & 0xFF, (bytesPerRow >> 8) & 0xFF, height & 0xFF, (height >> 8) & 0xFF]);
    const footer = new Uint8Array([0x0A, 0x0A, 0x0A]);
    const fullPayload = new Uint8Array(header.length + rasterData.length + footer.length);
    fullPayload.set(header, 0);
    fullPayload.set(rasterData, header.length);
    fullPayload.set(footer, header.length + rasterData.length);

    const chunkSize = 100;
    for (let i = 0; i < fullPayload.length; i += chunkSize) {
      await btCharacteristic.writeValue(fullPayload.slice(i, i + chunkSize));
    }

  } catch (err) {
    // यदि यूज़र ने खुद बॉक्स बंद किया है (NotFoundError), तो कोई एरर न दिखाएं
    if (err.name === 'NotFoundError' || err.message.includes('cancelled')) return;
    alert("प्रिंटर कनेक्ट नहीं हुआ / Printer Error: " + err.message);
  }
}
