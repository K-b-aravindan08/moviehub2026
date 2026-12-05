from PIL import Image, ImageDraw


def make_icon(size, filename):
    image = Image.new("RGBA", (size, size), (8, 8, 8, 255))
    draw = ImageDraw.Draw(image)
    inset = max(2, size // 16)
    red = (161, 13, 34, 255)
    gold = (212, 175, 55, 255)
    draw.ellipse((inset, inset, size-inset, size-inset), outline=red, width=max(2, size//32))
    cx, cy = size // 2, size // 2
    m = size // 8
    draw.polygon([(m, size-m), (m, m), (2*m, m), (cx, int(size*.58)), (size-2*m, m), (size-m, m),
                  (size-m, size-m), (int(size*.72), size-m), (int(size*.72), int(size*.45)),
                  (cx, int(size*.68)), (int(size*.28), int(size*.45)), (int(size*.28), size-m)], fill=gold)
    draw.polygon([(int(size*.43), int(size*.38)), (int(size*.43), int(size*.62)),
                  (int(size*.68), int(size*.50))], fill=(255,255,255,255))
    image.save(filename)


make_icon(16, "static/favicon-16x16.png")
make_icon(32, "static/favicon-32x32.png")
make_icon(180, "static/apple-touch-icon.png")
make_icon(192, "static/android-chrome-192x192.png")
make_icon(512, "static/android-chrome-512x512.png")

icon = Image.open("static/favicon-32x32.png")
icon.save("static/favicon.ico", format="ICO", sizes=[(16, 16), (32, 32)])

Image.open("static/android-chrome-32x32.png") if __import__("os").path.exists("static/android-chrome-32x32.png") else None
