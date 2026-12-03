# Battle & Cutscene (Owlbear Rodeo)

## ปล่อยให้ทุกคนใช้ (ทำครั้งเดียว)
1. สร้าง repo ใหม่บน GitHub (Public) แล้วอัปโหลดไฟล์ทั้งหมดในโฟลเดอร์นี้ขึ้นไปที่ branch `main`
   (รวมโฟลเดอร์ `.github` ด้วย ถ้าลากผ่านเว็บไม่ติด ให้ใช้ GitHub Desktop)
2. Settings > Pages > Source เลือก **GitHub Actions**
3. รอแท็บ Actions ขึ้นเครื่องหมายถูก (ประมาณ 1 นาที)
4. ลิงก์ extension คือ `https://<ชื่อผู้ใช้>.github.io/<ชื่อ repo>/manifest.json`
5. ทุกคน (GM และผู้เล่น) ไปที่ Owlbear Rodeo > Profile > Add Extension > วางลิงก์นี้ ครั้งเดียว

## อัปเดต
แก้ไฟล์ใน GitHub แล้ว Commit ที่ `main` ระบบ build และเผยแพร่ใหม่เอง (~1 นาที)
ผู้เล่นไม่ต้องทำอะไร แค่รีเฟรชหน้า Owlbear

## ทดสอบในเครื่อง
`npm install` แล้ว `npm run dev` เปิด http://localhost:5173/overlay.html ดูเอฟเฟกต์ได้เลย (คลิกเพื่อเล่นซ้ำ)

## ใช้งาน (GM)
เลือก token ผู้เล่นบนแมพ > เปิด extension > "เพิ่ม token ที่เลือกอยู่" > "เล่นให้ทุกคน"
