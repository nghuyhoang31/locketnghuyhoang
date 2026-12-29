# Locket Nguyễn Huy Hoàng

## Deploy trên Render

- Runtime: Node
- Node.js: 20 trở lên
- Build Command: `npm install`
- Start Command: `npm start`

## Environment Variables

Thiết lập trong Render → Environment:

- `PAYOS_CLIENT_ID`
- `PAYOS_API_KEY`
- `PAYOS_CHECKSUM_KEY`
- `BASE_URL=https://locketnghuyhoang.onrender.com`
- `TELEGRAM_BOT_TOKEN` (nếu dùng Telegram thật)
- `TELEGRAM_CHAT_ID` (nếu dùng Telegram thật)

Không commit file `.env` hoặc thông tin bí mật lên GitHub.

## PayOS Webhook

Trong trang quản lý PayOS, cấu hình URL webhook của kênh thanh toán là:
`https://locketnghuyhoang.onrender.com/api/payos-webhook`

Webhook phải được xác thực chữ ký trước khi cập nhật trạng thái đơn. Trình duyệt không thể tự đánh dấu đơn đã thanh toán.

## Lưu ý dữ liệu đơn hàng

Bản hiện tại lưu `orders.json` trên filesystem. Filesystem của Render Web Service thông thường không phải nơi lưu dữ liệu bền vững; hãy gắn Persistent Disk (nếu gói Render hỗ trợ) hoặc chuyển sang PostgreSQL trước khi nhận đơn thật quy mô lớn.
