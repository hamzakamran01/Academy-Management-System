/**
 * WhatsApp invitations sent to parents with their setup link. A wa.me link can
 * carry only one pre-typed message, so English and Urdu are separate texts the
 * office sends one after the other.
 */
export type InviteLang = "en" | "ur";

export function parentInviteMessage(lang: InviteLang, link: string): string {
  if (lang === "ur") {
    return `محترم والدین،

کامران میتھس اینڈ سائنس اکیڈمی نے والدین کی سہولت کے لیے ایک نئی موبائل ایپ بنائی ہے۔

اب آپ گھر بیٹھے اپنے بچوں کی روزانہ کی ڈائری، ٹیسٹ کے نمبر، پڑھائی کی مکمل رپورٹ، کلاس ورک اور ہوم ورک ایک ہی ایپ پر آسانی سے دیکھ سکتے ہیں۔

ایپ استعمال کرنے کا طریقہ:

1. نیچے دیے گئے لنک پر کلک کریں۔
2. اپنا پاس ورڈ بنائیں۔
3. ہوم پیج پر موجود Install App کے بٹن پر کلک کریں۔
4. ایپ آپ کے موبائل میں انسٹال ہو جائے گی۔ آپ اسے اپنے موبائل کی باقی ایپس کے ساتھ دیکھ سکیں گے اور روزانہ وہیں سے کھول کر استعمال کر سکیں گے۔

🔗 ${link}

اب آپ کو اپنے بچوں کی پڑھائی سے متعلق تمام معلومات اسی ایپ پر ملیں گی۔

اگر ایپ استعمال کرنے میں کوئی مشکل پیش آئے یا کوئی سوال ہو تو ہم سے رابطہ کریں۔

شکریہ!
کامران میتھس اینڈ سائنس اکیڈمی`;
  }
  return `*Dear Parents,*

Kamran Maths and Science Academy has launched its own digital app to help you stay updated on your child's academic progress.

Through this app, you can easily access your child's daily diary, test scores, performance reports, classwork and homework updates — all in one place.

To get started:

1. Click on the link below.
2. Set up your password.
3. Click on the Install App button on the home page.
4. The app will be installed on your phone. You can find it alongside your other mobile apps and use it daily.

🔗 ${link}

All future academic updates about your child will be available on this app.

If you face any difficulty or have any questions, please feel free to contact us.

*Thank you!*
~*Kamran Maths and Science Academy*`;
}
