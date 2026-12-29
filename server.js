require('dotenv').config();
const express = require('express');
const cors = require('cors');
const axios = require('axios');
const fs = require('fs');
const path = require('path');
const { PayOS } = require('@payos/node');

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const payOS = new PayOS({
  clientId: process.env.PAYOS_CLIENT_ID,
  apiKey: process.env.PAYOS_API_KEY,
  checksumKey: process.env.PAYOS_CHECKSUM_KEY,
});

const ORDERS_FILE = path.join(__dirname, 'orders.json');

function loadOrders() {
  try {
    if (!fs.existsSync(ORDERS_FILE)) return new Map();
    const raw = JSON.parse(fs.readFileSync(ORDERS_FILE, 'utf8'));
    return new Map(Object.entries(raw).map(([k, v]) => [Number(k), v]));
  } catch (err) {
    console.error('Lỗi đọc orders.json:', err.message);
    return new Map();
  }
}

function saveOrders(map) {
  try {
    const obj = Object.fromEntries(map.entries());
    fs.writeFileSync(ORDERS_FILE, JSON.stringify(obj, null, 2), 'utf8');
  } catch (err) {
    console.error('Lỗi ghi orders.json:', err.message);
  }
}

const orders = loadOrders();

// Bảng giá đồng bộ từ 2 ảnh bạn gửi
const PACKAGES = {
  // iOS
  PKG_7D_95404: { name: 'Gói dùng thử 5 ngày (iOS)', amount: 39000 },
  PKG_30D_724AC: { name: 'Gói 1 tháng 30 ngày (iOS)', amount: 49000 },
  VIP_365D: { name: 'Gói 1 năm 365 ngày (iOS)', amount: 59000 },
  PKG_LIFETIME_CBEA6: { name: 'Gói vĩnh viễn ∞ ngày (iOS)', amount: 79000 },
  PKG_30D_9FD09: { name: 'Gói 9in1 1 tháng (30 ngày)', amount: 119000 },
  PKG_365D_9IN1: { name: 'Gói 9in1 1 năm (365 ngày)', amount: 149000 },
  PKG_30D_CA3DA: { name: 'Gói 9in1 vĩnh viễn (∞ ngày)', amount: 179000 },
  // Android
  ANDROID_30D_BF222: { name: 'Gói Android 6 tháng (180 ngày)', amount: 59000 },
  ANDROID_365D: { name: 'Gói Android 1 năm (365 ngày)', amount: 69000 },
  // App lẻ
  PKG_30D_70FA6: { name: 'Meitu 1 tháng', amount: 50000 },
  PKG_30D_2CE84: { name: 'Meitu 1 năm', amount: 150000 },
  PKG_LIFETIME_131A9: { name: 'Meitu Vĩnh viễn', amount: 200000 },
  PKG_30D_45321: { name: 'Wink 1 tháng', amount: 50000 },
  PKG_365D_4542F: { name: 'Wink 1 năm', amount: 150000 },
  PKG_LIFETIME_C92A2: { name: 'Wink Vĩnh viễn', amount: 200000 },
  NFLX_30D: { name: 'Netflix 1 tháng', amount: 50000 }, NFLX_365D: { name: 'Netflix 1 năm', amount: 150000 }, NFLX_VV: { name: 'Netflix Vĩnh viễn', amount: 200000 },
  DUO_30D: { name: 'Duolingo 1 tháng', amount: 50000 }, DUO_365D: { name: 'Duolingo 1 năm', amount: 150000 }, DUO_VV: { name: 'Duolingo Vĩnh viễn', amount: 200000 },
  CS_30D: { name: 'CamScanner 1 tháng', amount: 50000 }, CS_365D: { name: 'CamScanner 1 năm', amount: 150000 }, CS_VV: { name: 'CamScanner Vĩnh viễn', amount: 200000 },
  ELSA_30D: { name: 'Elsa Speak 1 tháng', amount: 50000 }, ELSA_365D: { name: 'Elsa Speak 1 năm', amount: 150000 }, ELSA_VV: { name: 'Elsa Speak Vĩnh viễn', amount: 200000 },
  AM_30D: { name: 'Alight Motion 1 tháng', amount: 50000 }, AM_365D: { name: 'Alight Motion 1 năm', amount: 150000 }, AM_VV: { name: 'Alight Motion Vĩnh viễn', amount: 200000 },
};

async function sendTelegramOrderAlert(order) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chatId) return;

  const money = Number(order.amount).toLocaleString('vi-VN') + 'đ';
  const text = [
    '<b>DON PAYOS MOI - CHO KICH HOAT</b>',
    `• Ma don: <code>${order.orderCode}</code>`,
    `• Goi: <b>${order.packageName}</b> (<code>${order.packageId}</code>)`,
    `• Tai khoan/Link: <code>${order.username}</code>`,
    `• So tien: <b>${money}</b>`,
    '• CTV: https://locket.jayteam.click/ctv2',
    `• Xong don go: <code>/done ${order.orderCode}</code>`,
  ].join('\n');

  try {
    await axios.post(
      `https://api.telegram.org/bot${token}/sendMessage`,
      { chat_id: chatId, text, parse_mode: 'HTML', disable_web_page_preview: true },
      { timeout: 10000 }
    );
  } catch (err) {
    console.error('Lỗi gửi Telegram:', err.response?.data || err.message);
  }
}

app.post('/api/create-payment', async (req, res) => {
  try {
    const { username, packageId } = req.body;
    const pkg = PACKAGES[packageId];
    if (!username || !pkg) {
      return res.status(400).json({ error: 'Thiếu username/link hoặc mã gói không hợp lệ.' });
    }

    if (!process.env.PAYOS_CLIENT_ID || !process.env.PAYOS_API_KEY || !process.env.PAYOS_CHECKSUM_KEY) {
      return res.status(503).json({ error: 'Máy chủ chưa cấu hình đủ thông tin PayOS.' });
    }

    let orderCode;
    do { orderCode = Number(String(Date.now()).slice(-8)); } while (orders.has(orderCode));
    const baseUrl = (process.env.BASE_URL || 'https://locketnghuyhoang.onrender.com').replace(/\/$/, '');

    const paymentLinkRes = await payOS.paymentRequests.create({
      orderCode,
      amount: pkg.amount,
      description: `LKG ${orderCode}`.slice(0, 25),
      items: [{ name: pkg.name, quantity: 1, price: pkg.amount }],
      returnUrl: `${baseUrl}/?orderCode=${orderCode}&status=success`,
      cancelUrl: `${baseUrl}/?orderCode=${orderCode}&status=cancel`,
    });

    orders.set(orderCode, {
      orderCode,
      username: String(username).trim(),
      packageId,
      packageName: pkg.name,
      amount: pkg.amount,
      status: 'PENDING',
      notifiedTelegram: false,
      note: 'Chờ thanh toán PayOS...',
      createdAt: new Date().toISOString(),
    });
    saveOrders(orders);

    res.json({
      orderCode,
      amount: pkg.amount,
      qrCode: paymentLinkRes.qrCode,
      checkoutUrl: paymentLinkRes.checkoutUrl,
      accountNumber: paymentLinkRes.accountNumber,
      accountName: paymentLinkRes.accountName,
      bin: paymentLinkRes.bin,
      description: paymentLinkRes.description,
    });
  } catch (err) {
    console.error('Lỗi tạo đơn PayOS:', err);
    res.status(500).json({ error: 'Không tạo được link thanh toán PayOS.' });
  }
});

app.post('/api/payos-webhook', async (req, res) => {
  try {
    const verified = await payOS.webhooks.verify(req.body);
    const webhookData = verified?.data || verified;
    const order = orders.get(Number(webhookData.orderCode));
    if (!order) return res.json({ success: true });

    // Chỉ cập nhật đơn khi chữ ký hợp lệ, giao dịch thành công và số tiền khớp.
    if (String(webhookData.code) !== '00' || Number(webhookData.amount) !== Number(order.amount)) {
      return res.status(400).json({ success: false, message: 'Giao dịch không thành công hoặc số tiền không khớp.' });
    }

    if (order.status === 'PENDING') {
      order.status = 'PAID_WAIT_ACTIVE';
      order.note = 'Đã nhận tiền. Đơn đang chờ kích hoạt trên CTV.';
      orders.set(order.orderCode, order);

      if (!order.notifiedTelegram) {
        order.notifiedTelegram = true;
        orders.set(order.orderCode, order);
        await sendTelegramOrderAlert(order);
      }
      saveOrders(orders);
    }
    res.json({ success: true });
  } catch (err) {
    res.status(400).json({ success: false, message: 'Invalid signature' });
  }
});

app.get('/api/order/:orderCode', (req, res) => {
  const order = orders.get(Number(req.params.orderCode));
  if (!order) return res.status(404).json({ error: 'Không tìm thấy đơn hàng.' });
  res.json({
    orderCode: order.orderCode, username: order.username, packageId: order.packageId,
    packageName: order.packageName, amount: order.amount, status: order.status,
    note: order.note, createdAt: order.createdAt,
  });
});

app.get('/api/health', (_req, res) => res.json({ ok: true, payosConfigured: Boolean(process.env.PAYOS_CLIENT_ID && process.env.PAYOS_API_KEY && process.env.PAYOS_CHECKSUM_KEY) }));

function startTelegramCommandListener() {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const allowedChatId = String(process.env.TELEGRAM_CHAT_ID || '');
  if (!token || !allowedChatId) return;

  let offset = 0;
  async function replyTelegram(chatId, text) {
    try {
      await axios.post(
        `https://api.telegram.org/bot${token}/sendMessage`,
        { chat_id: chatId, text, parse_mode: 'HTML' },
        { timeout: 10000 }
      );
    } catch (err) {
      console.error('Lỗi phản hồi Telegram:', err.message);
    }
  }

  async function poll() {
    try {
      const res = await axios.get(`https://api.telegram.org/bot${token}/getUpdates`, {
        params: { offset, timeout: 25 },
        timeout: 35000,
      });
      for (const upd of res.data?.result || []) {
        offset = upd.update_id + 1;
        const msg = upd.message;
        if (!msg?.text || String(msg.chat.id) !== allowedChatId) continue;

        const text = msg.text.trim();
        if (text === '/list') {
          const pending = [...orders.values()].filter((o) => o.status === 'PAID_WAIT_ACTIVE');
          if (!pending.length) {
            await replyTelegram(allowedChatId, 'Hiện không có đơn nào đang chờ kích hoạt.');
          } else {
            const lines = pending.map(
              (o) => `• <code>${o.orderCode}</code> | <code>${o.packageId}</code> | <code>${o.username}</code>`
            );
            await replyTelegram(allowedChatId, '<b>Đơn chờ kích:</b>\n' + lines.join('\n'));
          }
          continue;
        }
        const doneMatch = text.match(/^\/done(?:@\w+)?\s+(\d+)$/);
        if (doneMatch) {
          const orderCode = Number(doneMatch[1]);
          const order = orders.get(orderCode);
          if (!order) {
            await replyTelegram(allowedChatId, `Không tìm thấy đơn <code>${orderCode}</code>.`);
          } else {
            order.status = 'COMPLETED';
            order.note = 'Đã kích hoạt thành công.';
            orders.set(orderCode, order);
            saveOrders(orders);
            await replyTelegram(allowedChatId, `Đã xác nhận xong đơn <code>${orderCode}</code>.`);
          }
        }
      }
    } catch (err) {
      if (err.code !== 'ECONNABORTED') console.error('Telegram poll lỗi:', err.message);
    } finally {
      setTimeout(poll, 1000);
    }
  }
  poll();
}

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Server chạy trên cổng ${PORT}`);
  startTelegramCommandListener();
});
