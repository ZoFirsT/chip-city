# Chip City

เว็บไซต์ร้านคุกกี้ Chip City สองภาษา (ไทย/อังกฤษ) พร้อมหลังบ้านให้เจ้าของร้านแก้ข้อมูลเอง

เว็บจริง: https://cookies.chipcity.workers.dev

## มีอะไรบ้าง

- โหลโน้ต: ใครก็เขียนโน้ตถึงน้องที่บ้านเด็กได้ ร้านพิมพ์ออกกระดาษไปส่งพร้อมคุกกี้
- โหลเงิน: ยอดที่ร้านโอนให้บ้านเด็กแล้ว พร้อมรายการโอน
- รูปจากวันที่เอาคุกกี้ไปให้น้อง
- เมนู วิธีสั่ง และช่องทางติดต่อร้าน

## ทำด้วย

Cloudflare Workers และ D1 (แผนฟรี) หน้าเว็บเป็น HTML, CSS และ JavaScript ไม่ใช้ framework

| ไฟล์ | คืออะไร |
|---|---|
| `public/` | หน้าเว็บ รูป และการตั้งค่า header |
| `worker/` | API ที่รันบน Cloudflare Workers |
| `schema.sql` | ตารางฐานข้อมูล |
| `wrangler.toml` | การตั้งค่า Cloudflare |

## นำขึ้น Cloudflare

แก้ `database_id` และ `routes` ใน `wrangler.toml` ให้เป็นของบัญชีที่ใช้ก่อน

```bash
npx wrangler d1 create chip-city
npx wrangler d1 execute chip-city --remote --file=./schema.sql
npx wrangler deploy
```
