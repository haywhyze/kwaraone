# Draws the three fake letters used to test /api/letter. Every office, name, amount, account and
# link here is made up. Each page is marked "TEST LETTER, NOT REAL".
#   python3 supabase/tests/letters/make.py
import os, textwrap
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
MARK = "TEST LETTER, NOT REAL"

def font(size, bold=False):
    for path in (["/System/Library/Fonts/Supplemental/Arial Bold.ttf", "/Library/Fonts/Arial Bold.ttf"] if bold else []) + [
        "/System/Library/Fonts/Supplemental/Arial.ttf", "/Library/Fonts/Arial.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"]:
        if os.path.exists(path):
            return ImageFont.truetype(path, size)
    return ImageFont.load_default()

LETTERS = {
    "letter-1-revenue-en": ("KWARA SAMPLE REVENUE OFFICE (TEST)", "Demand Notice Unit, Sample House, Ilorin", "Ref: KSRO/TEST/2026/0042        Date: 15 December 2026", "To: The Occupier, Shop 12, Sample Plaza, Tanke, Ilorin", "DEMAND NOTICE: BUSINESS PREMISES LEVY 2026", [
        "Our records show that the business premises levy for the year 2026 has not been paid for the shop named above.",
        "The amount due is N18,500.00 (eighteen thousand five hundred naira): N15,000.00 levy and N3,500.00 late charge.",
        "You are required to pay on or before 14 January 2027. If payment is not made by that date, the shop may be sealed without further notice.",
        "Pay to Sample Bank account 0123456789 (Kwara Sample Revenue TEST) or online at www.pay-sample-test.example/levy. For questions call 0800 000 0000.",
        "Bring this notice and your receipt to the Demand Notice Unit for clearance.",
    ], "A. B. Sample, Head, Demand Notice Unit"),
    "letter-2-council-en": ("ILORIN SAMPLE LOCAL COUNCIL (TEST)", "Environmental Health Department", "Ref: ISLC/ENV/TEST/117        Date: 10 December 2026", "To: The Landlord, 4 Sample Close, Fate, Ilorin", "NOTICE TO CLEAR BLOCKED DRAINAGE", [
        "During inspection of Sample Close on 8 December 2026, the drainage in front of your house was found blocked with refuse and sand.",
        "A blocked drainage causes flooding and breeds mosquitoes.",
        "You are hereby asked to clear the drainage in front of your house within 21 days of the date of this notice.",
        "An officer will come back to inspect. If the drainage is not cleared, the matter will be sent to the Sample Sanitation Court.",
        "No payment is required for this notice. Do not give money to anyone because of it.",
    ], "C. D. Sample, Environmental Health Officer"),
    "letter-3-ward-pidgin": ("SAMPLE WARD DEVELOPMENT COMMITTEE (TEST)", "Gaa Akanbi Sample Area, Ilorin", "Ref: SWDC/TEST/09        Date: 12 December 2026", "To: All landlord and tenant for Sample Street", "NOTICE: WATER PIPE REPAIR AND MEETING", [
        "We dey inform una say the main water pipe for Sample Street don spoil and e need repair.",
        "Water no go run for the street from Monday 4 January 2027 reach Wednesday 6 January 2027 as dem go dey fix am.",
        "Abeg make every house store water before that Monday.",
        "Meeting go hold for the Sample Primary School field on Saturday 9 January 2027 by 4 o'clock for evening. Make one person from every house come.",
        "Every house go contribute N2,000 for the repair. Pay am by hand to the committee treasurer for the meeting and collect receipt. No send money to anybody phone.",
    ], "E. F. Sample, Secretary"),
}

for name, (office, sub, ref, to, title, paras, sign) in LETTERS.items():
    img = Image.new("RGB", (1240, 1754), "white")
    d = ImageDraw.Draw(img)
    d.rectangle([40, 40, 1200, 110], outline="red", width=4)
    d.text((620, 75), MARK, font=font(38, True), fill="red", anchor="mm")
    y = 160
    d.text((620, y), office, font=font(40, True), fill="black", anchor="mm"); y += 50
    d.text((620, y), sub, font=font(28), fill="black", anchor="mm"); y += 40
    d.line([80, y, 1160, y], fill="black", width=3); y += 40
    for t in (ref, to):
        d.text((80, y), t, font=font(28), fill="black"); y += 48
    y += 20
    d.text((80, y), title, font=font(32, True), fill="black"); y += 70
    for para in paras:
        for ln in textwrap.wrap(para, 72):
            d.text((80, y), ln, font=font(29), fill="black"); y += 42
        y += 24
    y += 40
    d.text((80, y), "Signed:", font=font(28), fill="black"); y += 44
    d.text((80, y), sign, font=font(28), fill="black")
    d.text((620, 1690), MARK, font=font(34, True), fill="red", anchor="mm")
    img.save(os.path.join(HERE, name + ".jpg"), quality=80)
    print(name, os.path.getsize(os.path.join(HERE, name + ".jpg")))
