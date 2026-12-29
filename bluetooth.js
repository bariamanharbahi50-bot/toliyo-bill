let btDevice = null;
let btCharacteristic = null;

async function printBluetoothReceipt(shop, cust, dt, items, total, t) {
  if (items.length === 0) return alert("बिल खाली है / Bill is empty!");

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

    // 2. बिल को कैनवास (Image) पर बनाएं ताकि हिंदी/गुजराती/मराठी साफ छपे (384px = 2-इंच प्रिंटर)
    const width = 384;
    const lineHeight = 32;
    const height = 180 + (items.length * 45);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = '#000000';
    ctx.textAlign = 'center';

    // दुकान का नाम और तारीख
    ctx.font = 'bold 24px sans-serif';
    ctx.fillText(shop, width / 2, 35);
    ctx.font = '16px sans-serif';
    ctx.fillText(dt, width / 2, 62);
    if (cust) ctx.fillText(`${cust}`, width / 2, 85);

    ctx.textAlign = 'left';
    ctx.fillText('------------------------------------------', 5, 108);

    // आइटम की लिस्ट
    let y = 135;
    items.forEach((item, idx) => {
      ctx.font = 'bold 18px sans-serif';
      ctx.fillText(`${idx + 1}. ${item.name}`, 5, y);
      ctx.font = '16px sans-serif';
      ctx.fillText(`   ${item.qty} ${item.unit} x ₹${item.rate}`, 5, y + 20);
      ctx.textAlign = 'right';
      ctx.fillText(`₹${item.amount}`, width - 5, y + 20);
      ctx.textAlign = 'left';
      y += 45;
    });

    ctx.fillText('------------------------------------------', 5, y);
    y += 30;
    ctx.font = 'bold 22px sans-serif';
    ctx.fillText(`${t.grandTotal}:`, 5, y);
    ctx.textAlign = 'right';
    ctx.fillText(`₹${total}`, width - 5, y);

    // 3. इमेज को थर्मल प्रिंटर कमांड (ESC/POS Raster) में बदलकर भेजें
    const imgData = ctx.getImageData(0, 0, width, height).data;
    const bytesPerRow = width / 8;
    const rasterData = new Uint8Array(bytesPerRow * height);

    for (let row = 0; row < height; row++) {
      for (let col = 0; col < width; col++) {
        const idx = (row * width + col) * 4;
        const avg = (imgData[idx] + imgData[idx + 1] + imgData[idx + 2]) / 3;
        if (avg < 128) {
          rasterData[row * bytesPerRow + (col >> 3)] |= (0x80 >> (col & 7));
        }
      }
    }

    // प्रिंटर इनिशियलाइज़ और प्रिंट कमांड
    const header = new Uint8Array([0x1B, 0x40, 0x1D, 0x76, 0x30, 0x00, bytesPerRow & 0xFF, (bytesPerRow >> 8) & 0xFF, height & 0xFF, (height >> 8) & 0xFF]);
    const footer = new Uint8Array([0x0A, 0x0A, 0x0A]);
    const fullPayload = new Uint8Array(header.length + rasterData.length + footer.length);
    fullPayload.set(header, 0);
    fullPayload.set(rasterData, header.length);
    fullPayload.set(footer, header.length + rasterData.length);

    // छोटे टुकड़ों (Chunks) में ब्लूटूथ पर डेटा भेजें
    const chunkSize = 100;
    for (let i = 0; i < fullPayload.length; i += chunkSize) {
      await btCharacteristic.writeValue(fullPayload.slice(i, i + chunkSize));
    }

  } catch (err) {
    alert("प्रिंटर कनेक्ट नहीं हुआ / Printer Error: " + err.message);
  }
}
