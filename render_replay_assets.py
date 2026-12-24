import os
import math
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter

WIDTH, HEIGHT = 1080, 1920
OUTPUT_DIR = r"C:\Users\urite\Desktop\Moodm-Replay-Assets"
ARTIFACT_DIR = r"C:\Users\urite\.gemini\antigravity\brain\7cc65992-92a7-4652-9131-68fe031aef2b"
WEB_IMG_DIR = r"web\public\images"

os.makedirs(OUTPUT_DIR, exist_ok=True)

# Helper to load fonts safely
def get_font(name="segoeuib.ttf", size=32):
    try:
        font_path = os.path.join(r"C:\Windows\Fonts", name)
        if os.path.exists(font_path):
            return ImageFont.truetype(font_path, size)
    except:
        pass
    try:
        return ImageFont.truetype("arial.ttf", size)
    except:
        return ImageFont.load_default()

# Load typography
FONT_HEAD_XL = get_font("segoeuib.ttf", 96)
FONT_HEAD_L  = get_font("segoeuib.ttf", 64)
FONT_HEAD_M  = get_font("segoeuib.ttf", 46)
FONT_TITLE_S = get_font("segoeuib.ttf", 34)
FONT_BODY    = get_font("segoeui.ttf", 26)
FONT_BODY_B  = get_font("segoeuib.ttf", 26)
FONT_SUB     = get_font("segoeui.ttf", 20)
FONT_SERIF_L = get_font("georgia.ttf", 52)
FONT_SERIF_I = get_font("georgiai.ttf", 34)
FONT_MONO    = get_font("consola.ttf", 22)
FONT_MONO_S  = get_font("consola.ttf", 18)

def create_base_canvas(blob1_col=(234, 211, 175), blob2_col=(74, 222, 128), dark_base=(10, 14, 18)):
    canvas = Image.new("RGBA", (WIDTH, HEIGHT), (*dark_base, 255))
    overlay = Image.new("RGBA", (WIDTH, HEIGHT), (0, 0, 0, 0))
    draw_ov = ImageDraw.Draw(overlay)
    
    # Blob 1
    b1_x, b1_y, b1_r = 250, 450, 420
    draw_ov.ellipse([b1_x - b1_r, b1_y - b1_r, b1_x + b1_r, b1_y + b1_r], fill=(*blob1_col, 50))
    
    # Blob 2
    b2_x, b2_y, b2_r = 850, 1350, 450
    draw_ov.ellipse([b2_x - b2_r, b2_y - b2_r, b2_x + b2_r, b2_y + b2_r], fill=(*blob2_col, 40))
    
    # Blob 3 (subtle center highlight)
    b3_x, b3_y, b3_r = 540, 960, 350
    draw_ov.ellipse([b3_x - b3_r, b3_y - b3_r, b3_x + b3_r, b3_y + b3_r], fill=(*blob1_col, 25))

    ambient = overlay.filter(ImageFilter.GaussianBlur(130))
    canvas = Image.alpha_composite(canvas, ambient)
    return canvas

def draw_glass_card(img, box, radius=32, fill=(255, 255, 255, 14), outline=(255, 255, 255, 38), width=2):
    card = Image.new("RGBA", (WIDTH, HEIGHT), (0, 0, 0, 0))
    d = ImageDraw.Draw(card)
    d.rounded_rectangle(box, radius=radius, fill=fill, outline=outline, width=width)
    return Image.alpha_composite(img, card)

def draw_top_nav(draw, chapter="REPLAY 2026"):
    # Brand
    draw.text((80, 100), "moodm.", font=FONT_HEAD_M, fill=(247, 244, 238, 255))
    # Pill tag
    pill_box = [WIDTH - 80 - 240, 105, WIDTH - 80, 160]
    draw.rounded_rectangle(pill_box, radius=28, fill=(255, 255, 255, 20), outline=(234, 211, 175, 140), width=2)
    draw.text((pill_box[0] + 120, pill_box[1] + 28), chapter, font=FONT_MONO_S, fill=(234, 211, 175, 255), anchor="mm")

def draw_circular_avatar(img, photo_path, center, radius, outline=(234, 211, 175, 255), outline_width=4):
    if not os.path.exists(photo_path):
        return img
    try:
        photo = Image.open(photo_path).convert("RGBA")
        size = radius * 2
        photo = photo.resize((size, size), Image.Resampling.LANCZOS)
        
        mask = Image.new("L", (size, size), 0)
        mask_draw = ImageDraw.Draw(mask)
        mask_draw.ellipse([0, 0, size, size], fill=255)
        
        layer = Image.new("RGBA", (WIDTH, HEIGHT), (0, 0, 0, 0))
        top_left = (center[0] - radius, center[1] - radius)
        layer.paste(photo, top_left, mask)
        
        # Draw outline
        draw_l = ImageDraw.Draw(layer)
        draw_l.ellipse([top_left[0], top_left[1], top_left[0] + size, top_left[1] + size], outline=outline, width=outline_width)
        
        return Image.alpha_composite(img, layer)
    except:
        return img

def render_scene_1():
    print("Rendering Scene 1: Apertura / Cover Hook...")
    canvas = create_base_canvas(blob1_col=(234, 211, 175), blob2_col=(100, 180, 220))
    draw = ImageDraw.Draw(canvas)
    draw_top_nav(draw, "NOVA 12.0 · 2026")
    
    # Hero Card
    card_box = [70, 240, WIDTH - 70, HEIGHT - 180]
    canvas = draw_glass_card(canvas, card_box, radius=40, fill=(22, 28, 34, 200), outline=(255, 255, 255, 45))
    draw = ImageDraw.Draw(canvas)
    
    # Badge
    badge_box = [WIDTH // 2 - 190, 310, WIDTH // 2 + 190, 365]
    draw.rounded_rectangle(badge_box, radius=28, fill=(234, 211, 175, 30), outline=(234, 211, 175, 120), width=2)
    draw.text((WIDTH // 2, 338), "CRÓNICA ANUAL · REPLAY", font=FONT_MONO, fill=(234, 211, 175, 255), anchor="mm")
    
    # Title
    draw.text((WIDTH // 2, 440), "Tu música", font=FONT_HEAD_XL, fill=(247, 244, 238, 255), anchor="mm")
    draw.text((WIDTH // 2, 535), "tiene una historia.", font=FONT_HEAD_XL, fill=(234, 211, 175, 255), anchor="mm")
    
    # Subtitle
    draw.text((WIDTH // 2, 620), "Todo lo que escuchaste en 2026, analizado con contexto.", font=FONT_BODY, fill=(160, 168, 174, 255), anchor="mm")
    
    # Center Image / Artwork Showcase
    rocky_path = os.path.join(WEB_IMG_DIR, "asap-rocky-login.jpg")
    if os.path.exists(rocky_path):
        art = Image.open(rocky_path).convert("RGBA")
        art = art.crop((200, 50, 1400, 1250))
        art = art.resize((680, 680), Image.Resampling.LANCZOS)
        
        art_mask = Image.new("L", (680, 680), 0)
        ImageDraw.Draw(art_mask).rounded_rectangle([0, 0, 680, 680], radius=32, fill=255)
        
        art_layer = Image.new("RGBA", (WIDTH, HEIGHT), (0, 0, 0, 0))
        art_pos = (WIDTH // 2 - 340, 710)
        art_layer.paste(art, art_pos, art_mask)
        
        # Border
        ImageDraw.Draw(art_layer).rounded_rectangle([art_pos[0], art_pos[1], art_pos[0] + 680, art_pos[1] + 680], radius=32, outline=(255, 255, 255, 50), width=3)
        canvas = Image.alpha_composite(canvas, art_layer)
        draw = ImageDraw.Draw(canvas)

    # Mini listening stats card at bottom of card
    inner_box = [130, 1450, WIDTH - 130, 1650]
    canvas = draw_glass_card(canvas, inner_box, radius=24, fill=(10, 15, 18, 160), outline=(255, 255, 255, 30))
    draw = ImageDraw.Draw(canvas)
    
    draw.text((170, 1500), "RESUMEN EJECUTIVO", font=FONT_MONO_S, fill=(234, 211, 175, 255))
    draw.text((170, 1550), "74,120 min · 262 artistas · 563 pistas", font=FONT_TITLE_S, fill=(247, 244, 238, 255))
    draw.text((170, 1600), "Impulsado por 02. Replay Intelligence & SQLite local", font=FONT_SUB, fill=(140, 150, 156, 255))
    
    # Bottom call to action
    draw.text((WIDTH // 2, HEIGHT - 100), "Desliza para explorar tus capítulos ↓", font=FONT_BODY, fill=(234, 211, 175, 255), anchor="mm")
    
    return canvas

def render_scene_2():
    print("Rendering Scene 2: Minutos de Escucha & Hábitos...")
    canvas = create_base_canvas(blob1_col=(220, 160, 80), blob2_col=(180, 80, 120))
    draw = ImageDraw.Draw(canvas)
    draw_top_nav(draw, "CAPÍTULO 01")
    
    # Header Tag
    draw.text((WIDTH // 2, 250), "TIEMPO & CONSTANCIA", font=FONT_MONO, fill=(234, 211, 175, 255), anchor="mm")
    draw.text((WIDTH // 2, 330), "Tus Minutos de Escucha", font=FONT_HEAD_L, fill=(247, 244, 238, 255), anchor="mm")
    
    # Big Number Glass Card
    card_1 = [70, 410, WIDTH - 70, 850]
    canvas = draw_glass_card(canvas, card_1, radius=36, fill=(22, 28, 34, 210), outline=(255, 255, 255, 50))
    draw = ImageDraw.Draw(canvas)
    
    draw.text((WIDTH // 2, 540), "74,120", font=FONT_HEAD_XL, fill=(247, 244, 238, 255), anchor="mm")
    draw.text((WIDTH // 2, 650), "MINUTOS ESCUCHADOS", font=FONT_HEAD_M, fill=(234, 211, 175, 255), anchor="mm")
    draw.text((WIDTH // 2, 740), "Equivalente a 51 días y 11 horas de música continua", font=FONT_BODY, fill=(160, 170, 178, 255), anchor="mm")
    draw.text((WIDTH // 2, 790), "Más del 96% de oyentes en tu género favorito", font=FONT_SUB, fill=(120, 130, 138, 255), anchor="mm")
    
    # Second Card: Hourly habits
    card_2 = [70, 910, WIDTH - 70, 1720]
    canvas = draw_glass_card(canvas, card_2, radius=36, fill=(22, 28, 34, 210), outline=(255, 255, 255, 50))
    draw = ImageDraw.Draw(canvas)
    
    draw.text((120, 970), "ESPECTRO HORARIO & MADRUGADAS", font=FONT_MONO, fill=(234, 211, 175, 255))
    draw.text((120, 1030), "02:00 AM — Tu momento de mayor inmersión", font=FONT_TITLE_S, fill=(247, 244, 238, 255))
    draw.text((120, 1080), "La IA detectó una preferencia marcada por hip-hop alternativo de madrugada.", font=FONT_BODY, fill=(160, 170, 178, 255))
    
    # Draw simulated 24h bar graph
    graph_left = 120
    graph_bottom = 1420
    graph_w = WIDTH - 240
    num_bars = 24
    bar_w = (graph_w - (num_bars - 1) * 8) // num_bars
    
    # Curve peaking at 2 AM (index 2) and 11 PM (index 23)
    weights = [
        0.8, 0.95, 1.0, 0.75, 0.4, 0.15, 0.1, 0.2, 0.35, 0.45, 0.5, 0.55,
        0.6, 0.65, 0.7, 0.75, 0.8, 0.7, 0.65, 0.75, 0.85, 0.9, 0.92, 0.88
    ]
    
    for i, w in enumerate(weights):
        bx = graph_left + i * (bar_w + 8)
        bar_h = int(w * 240)
        by = graph_bottom - bar_h
        col = (234, 211, 175, 240) if i in [1, 2, 3] else (255, 255, 255, 90)
        draw.rounded_rectangle([bx, by, bx + bar_w, graph_bottom], radius=4, fill=col)
        
    # X-axis labels
    draw.text((graph_left, graph_bottom + 15), "00h", font=FONT_MONO_S, fill=(130, 140, 148, 255))
    draw.text((graph_left + 6 * (bar_w + 8), graph_bottom + 15), "06h", font=FONT_MONO_S, fill=(130, 140, 148, 255))
    draw.text((graph_left + 12 * (bar_w + 8), graph_bottom + 15), "12h", font=FONT_MONO_S, fill=(130, 140, 148, 255))
    draw.text((graph_left + 18 * (bar_w + 8), graph_bottom + 15), "18h", font=FONT_MONO_S, fill=(130, 140, 148, 255))
    draw.text((graph_left + 23 * (bar_w + 8), graph_bottom + 15), "23h", font=FONT_MONO_S, fill=(130, 140, 148, 255))
    
    # Bottom stat capsules
    pill1 = [120, 1520, WIDTH // 2 - 20, 1650]
    pill2 = [WIDTH // 2 + 20, 1520, WIDTH - 120, 1650]
    canvas = draw_glass_card(canvas, pill1, radius=20, fill=(12, 17, 21, 140), outline=(255, 255, 255, 30))
    canvas = draw_glass_card(canvas, pill2, radius=20, fill=(12, 17, 21, 140), outline=(255, 255, 255, 30))
    draw = ImageDraw.Draw(canvas)
    
    draw.text((150, 1550), "FRANJA DOMINANTE", font=FONT_MONO_S, fill=(234, 211, 175, 255))
    draw.text((150, 1595), "Noches (48%)", font=FONT_TITLE_S, fill=(247, 244, 238, 255))
    
    draw.text((WIDTH // 2 + 50, 1550), "DÍA MÁS ACTIVO", font=FONT_MONO_S, fill=(234, 211, 175, 255))
    draw.text((WIDTH // 2 + 50, 1595), "Jueves", font=FONT_TITLE_S, fill=(247, 244, 238, 255))
    
    return canvas

def render_scene_3():
    print("Rendering Scene 3: Top 5 Artistas...")
    canvas = create_base_canvas(blob1_col=(234, 211, 175), blob2_col=(140, 190, 160))
    draw = ImageDraw.Draw(canvas)
    draw_top_nav(draw, "CAPÍTULO 02")
    
    draw.text((WIDTH // 2, 230), "JERARQUÍA SONORA", font=FONT_MONO, fill=(234, 211, 175, 255), anchor="mm")
    draw.text((WIDTH // 2, 300), "Tus Artistas Principales", font=FONT_HEAD_L, fill=(247, 244, 238, 255), anchor="mm")
    
    # #1 Artist Big Stage
    hero_card = [70, 370, WIDTH - 70, 940]
    canvas = draw_glass_card(canvas, hero_card, radius=36, fill=(24, 30, 36, 210), outline=(234, 211, 175, 120), width=2)
    draw = ImageDraw.Draw(canvas)
    
    # #1 Badge
    draw.rounded_rectangle([120, 420, 260, 475], radius=24, fill=(234, 211, 175, 255))
    draw.text((190, 448), "NÚMERO 1", font=FONT_MONO_S, fill=(12, 16, 20, 255), anchor="mm")
    
    draw.text((120, 530), "A$AP Rocky", font=FONT_HEAD_L, fill=(247, 244, 238, 255))
    draw.text((120, 600), "182 HORAS DE ESCUCHA", font=FONT_HEAD_M, fill=(234, 211, 175, 255))
    draw.text((120, 670), "3,410 reproducciones en 2026", font=FONT_BODY, fill=(180, 188, 194, 255))
    draw.text((120, 715), "Álbum más repetido: TESTING", font=FONT_BODY, fill=(140, 150, 158, 255))
    draw.text((120, 770), "Top 0.5% de oyentes a nivel global", font=FONT_SERIF_I, fill=(234, 211, 175, 255))
    
    # Draw avatar of A$AP Rocky inside hero card
    canvas = draw_circular_avatar(canvas, os.path.join(WEB_IMG_DIR, "asap-rocky-login.jpg"), (WIDTH - 250, 620), 150, outline=(234, 211, 175, 255), outline_width=6)
    draw = ImageDraw.Draw(canvas)

    # 4 rows for #2, #3, #4, #5
    artists_data = [
        ("#2", "Kendrick Lamar", "94 h · Mr. Morale & The Big Steppers", "artist-kendrick.jpg"),
        ("#3", "The Weeknd", "76 h · After Hours / Dawn FM", "artist-weeknd.jpg"),
        ("#4", "Travis Scott", "58 h · UTOPIA / ASTROWORLD", "artist-travis.jpg"),
        ("#5", "Tyler, the Creator", "43 h · CALL ME IF YOU GET LOST", "artist-tyler.jpg"),
    ]
    
    y_start = 980
    row_h = 165
    gap = 20
    
    for i, (rank, name, subtitle, photo) in enumerate(artists_data):
        box = [70, y_start + i * (row_h + gap), WIDTH - 70, y_start + i * (row_h + gap) + row_h]
        canvas = draw_glass_card(canvas, box, radius=24, fill=(18, 24, 28, 170), outline=(255, 255, 255, 30))
        draw = ImageDraw.Draw(canvas)
        
        # Rank label
        draw.text((120, box[1] + row_h // 2), rank, font=FONT_HEAD_M, fill=(234, 211, 175, 255), anchor="lm")
        
        # Avatar
        photo_path = os.path.join(WEB_IMG_DIR, photo)
        canvas = draw_circular_avatar(canvas, photo_path, (260, box[1] + row_h // 2), 55, outline=(255, 255, 255, 60), outline_width=3)
        draw = ImageDraw.Draw(canvas)
        
        # Info
        draw.text((350, box[1] + 50), name, font=FONT_TITLE_S, fill=(247, 244, 238, 255))
        draw.text((350, box[1] + 98), subtitle, font=FONT_SUB, fill=(145, 155, 162, 255))
        
    return canvas

def render_scene_4():
    print("Rendering Scene 4: Canción del Año & Letras...")
    canvas = create_base_canvas(blob1_col=(234, 211, 175), blob2_col=(80, 140, 200))
    draw = ImageDraw.Draw(canvas)
    draw_top_nav(draw, "CAPÍTULO 03")
    
    draw.text((WIDTH // 2, 230), "TU BANDA SONORA", font=FONT_MONO, fill=(234, 211, 175, 255), anchor="mm")
    draw.text((WIDTH // 2, 300), "Canción del Año", font=FONT_HEAD_L, fill=(247, 244, 238, 255), anchor="mm")
    
    # Vinyl Sleeve Card
    card_box = [70, 370, WIDTH - 70, 1150]
    canvas = draw_glass_card(canvas, card_box, radius=36, fill=(22, 28, 34, 210), outline=(255, 255, 255, 45))
    draw = ImageDraw.Draw(canvas)
    
    # Simulated Vinyl Sleeve & Record
    # 1. Vinyl disc peeking
    vinyl_layer = Image.new("RGBA", (WIDTH, HEIGHT), (0, 0, 0, 0))
    v_draw = ImageDraw.Draw(vinyl_layer)
    v_center = (WIDTH // 2 + 130, 660)
    v_radius = 240
    
    # Vinyl grooves
    v_draw.ellipse([v_center[0] - v_radius, v_center[1] - v_radius, v_center[0] + v_radius, v_center[1] + v_radius], fill=(16, 16, 18, 255), outline=(50, 50, 55, 255), width=3)
    for r_groove in range(v_radius - 20, 90, -18):
        v_draw.ellipse([v_center[0] - r_groove, v_center[1] - r_groove, v_center[0] + r_groove, v_center[1] + r_groove], outline=(28, 28, 32, 255), width=1)
    # Center label
    v_draw.ellipse([v_center[0] - 80, v_center[1] - 80, v_center[0] + 80, v_center[1] + 80], fill=(234, 211, 175, 255))
    v_draw.ellipse([v_center[0] - 15, v_center[1] - 15, v_center[0] + 15, v_center[1] + 15], fill=(10, 14, 18, 255))
    
    canvas = Image.alpha_composite(canvas, vinyl_layer)
    draw = ImageDraw.Draw(canvas)
    
    # 2. Cover image on top of left half
    cover_path = os.path.join(WEB_IMG_DIR, "album-testing.jpg")
    if os.path.exists(cover_path):
        cover = Image.open(cover_path).convert("RGBA")
        cover = cover.resize((480, 480), Image.Resampling.LANCZOS)
        
        c_mask = Image.new("L", (480, 480), 0)
        ImageDraw.Draw(c_mask).rounded_rectangle([0, 0, 480, 480], radius=24, fill=255)
        
        c_layer = Image.new("RGBA", (WIDTH, HEIGHT), (0, 0, 0, 0))
        c_pos = (WIDTH // 2 - 360, 420)
        c_layer.paste(cover, c_pos, c_mask)
        ImageDraw.Draw(c_layer).rounded_rectangle([c_pos[0], c_pos[1], c_pos[0] + 480, c_pos[1] + 480], radius=24, outline=(255, 255, 255, 80), width=3)
        canvas = Image.alpha_composite(canvas, c_layer)
        draw = ImageDraw.Draw(canvas)

    # Track Metadata inside card
    draw.text((WIDTH // 2, 940), "Fukk Sleep (feat. FKA twigs)", font=FONT_HEAD_M, fill=(247, 244, 238, 255), anchor="mm")
    draw.text((WIDTH // 2, 1000), "A$AP Rocky — TESTING", font=FONT_BODY_B, fill=(234, 211, 175, 255), anchor="mm")
    draw.text((WIDTH // 2, 1060), "342 reproducciones · 1,480 minutos de escucha", font=FONT_SUB, fill=(150, 160, 168, 255), anchor="mm")
    
    # Lyrics Quote Card
    lyrics_box = [70, 1200, WIDTH - 70, 1740]
    canvas = draw_glass_card(canvas, lyrics_box, radius=36, fill=(22, 28, 34, 210), outline=(234, 211, 175, 90))
    draw = ImageDraw.Draw(canvas)
    
    draw.text((120, 1260), "VERSO ICÓNICO SINCRO", font=FONT_MONO, fill=(234, 211, 175, 255))
    draw.text((120, 1370), "«Fukk sleep,", font=FONT_SERIF_L, fill=(247, 244, 238, 255))
    draw.text((120, 1450), "toast up for the ones", font=FONT_SERIF_L, fill=(247, 244, 238, 255))
    draw.text((120, 1530), "that know us.»", font=FONT_SERIF_L, fill=(234, 211, 175, 255))
    draw.text((120, 1650), "Tu línea más repetida en las madrugadas de octubre", font=FONT_BODY, fill=(155, 165, 172, 255))
    
    return canvas

def render_scene_5():
    print("Rendering Scene 5: Crónica IA & Cierre...")
    canvas = create_base_canvas(blob1_col=(234, 211, 175), blob2_col=(180, 150, 100))
    draw = ImageDraw.Draw(canvas)
    draw_top_nav(draw, "CRÓNICA 2026")
    
    draw.text((WIDTH // 2, 230), "02. REPLAY INTELLIGENCE", font=FONT_MONO, fill=(234, 211, 175, 255), anchor="mm")
    draw.text((WIDTH // 2, 300), "Tu Identidad Sonora", font=FONT_HEAD_L, fill=(247, 244, 238, 255), anchor="mm")
    
    # Narrative Glass Card
    card_box = [70, 370, WIDTH - 70, 1200]
    canvas = draw_glass_card(canvas, card_box, radius=36, fill=(22, 28, 34, 210), outline=(234, 211, 175, 100), width=2)
    draw = ImageDraw.Draw(canvas)
    
    draw.rounded_rectangle([120, 430, 480, 485], radius=24, fill=(234, 211, 175, 255))
    draw.text((300, 458), "CAPÍTULO NARRATIVO", font=FONT_MONO_S, fill=(10, 14, 18, 255), anchor="mm")
    
    draw.text((120, 560), "«Madrugadas", font=FONT_SERIF_L, fill=(247, 244, 238, 255))
    draw.text((120, 630), "Experimentales»", font=FONT_SERIF_L, fill=(234, 211, 175, 255))
    
    # Narrative text paragraph
    lines = [
        "En 2026 desafiaste las listas comerciales y",
        "los patrones predecibles. Durante los meses de",
        "otoño, tu escucha se concentró entre la 1:00",
        "y las 4:00 AM, volcándote hacia producciones",
        "de hip-hop psicodélico, texturas atmosféricas",
        "y mezclas con distorsión analógica.",
        "",
        "Descubriste a profundidad el universo sonoro de",
        "TESTING y obras con afinidad acústica directa.",
    ]
    
    y_text = 720
    for l in lines:
        draw.text((120, y_text), l, font=FONT_BODY, fill=(185, 192, 198, 255))
        y_text += 45
        
    # Personality pills inside card
    p1 = [120, 1060, WIDTH // 2 - 20, 1140]
    p2 = [WIDTH // 2 + 20, 1060, WIDTH - 120, 1140]
    canvas = draw_glass_card(canvas, p1, radius=20, fill=(10, 15, 18, 160), outline=(255, 255, 255, 30))
    canvas = draw_glass_card(canvas, p2, radius=20, fill=(10, 15, 18, 160), outline=(255, 255, 255, 30))
    draw = ImageDraw.Draw(canvas)
    
    draw.text((140, 1090), "Perfil: Noctámbulo", font=FONT_BODY_B, fill=(234, 211, 175, 255))
    draw.text((WIDTH // 2 + 40, 1090), "84% Afinidad Acústica", font=FONT_BODY_B, fill=(247, 244, 238, 255))
    
    # Final Share / Seal Card
    seal_box = [70, 1260, WIDTH - 70, 1740]
    canvas = draw_glass_card(canvas, seal_box, radius=36, fill=(22, 28, 34, 210), outline=(255, 255, 255, 45))
    draw = ImageDraw.Draw(canvas)
    
    # Gold Seal circle
    s_center = (WIDTH // 2, 1420)
    s_r = 95
    draw.ellipse([s_center[0] - s_r, s_center[1] - s_r, s_center[0] + s_r, s_center[1] + s_r], outline=(234, 211, 175, 255), width=3)
    draw.ellipse([s_center[0] - s_r + 10, s_center[1] - s_r + 10, s_center[0] + s_r - 10, s_center[1] + s_r - 10], outline=(234, 211, 175, 120), width=1)
    draw.text(s_center, "2026\nMOODM", font=FONT_TITLE_S, fill=(234, 211, 175, 255), anchor="mm")
    
    draw.text((WIDTH // 2, 1580), "Tu música se queda contigo.", font=FONT_TITLE_S, fill=(247, 244, 238, 255), anchor="mm")
    draw.text((WIDTH // 2, 1640), "Privacidad absoluta · Datos conservados en tu SQLite local", font=FONT_SUB, fill=(140, 150, 158, 255), anchor="mm")
    draw.text((WIDTH // 2, 1690), "moodm.app · Comparte tu Replay", font=FONT_MONO_S, fill=(234, 211, 175, 255), anchor="mm")
    
    return canvas

# Render and save everything!
scenes = [
    ("01_Replay_Apertura_1080x1920.png", render_scene_1()),
    ("02_Replay_Minutos_Habitos_1080x1920.png", render_scene_2()),
    ("03_Replay_Top_Artistas_1080x1920.png", render_scene_3()),
    ("04_Replay_Cancion_Del_Ano_1080x1920.png", render_scene_4()),
    ("05_Replay_Cronica_Cierre_1080x1920.png", render_scene_5()),
]

print("Saving master scenes to Desktop and Artifact directory...")
for filename, img in scenes:
    dest1 = os.path.join(OUTPUT_DIR, filename)
    dest2 = os.path.join(ARTIFACT_DIR, filename)
    img.save(dest1, "PNG", optimize=True)
    img.save(dest2, "PNG", optimize=True)
    print(" - Saved:", filename)

# Also create a composite 16:9 storyboard sheet showing all 5 panels side by side
print("Creating 16:9 Storyboard overview sheet...")
story_w = 1920
story_h = 1080
sheet = Image.new("RGBA", (story_w, story_h), (8, 12, 16, 255))

panel_w = 340
panel_h = int(340 * (1920 / 1080))  # approx 604 px
y_offset = (story_h - panel_h) // 2 + 40
margin_x = (story_w - (5 * panel_w + 4 * 24)) // 2

for i, (fname, img) in enumerate(scenes):
    resized = img.resize((panel_w, panel_h), Image.Resampling.LANCZOS)
    x = margin_x + i * (panel_w + 24)
    sheet.paste(resized, (x, y_offset))
    # Border
    ImageDraw.Draw(sheet).rounded_rectangle([x, y_offset, x + panel_w, y_offset + panel_h], radius=12, outline=(255, 255, 255, 50), width=2)

s_draw = ImageDraw.Draw(sheet)
s_draw.text((story_w // 2, 60), "MOODM REPLAY 2026 · STORYBOARD MAESTRO 9:16", font=FONT_HEAD_M, fill=(247, 244, 238, 255), anchor="mm")
s_draw.text((story_w // 2, 110), "5 Escenas Renderizadas en 1080×1920 px (Apple Music Motion Aesthetic)", font=FONT_BODY, fill=(234, 211, 175, 255), anchor="mm")

story_out1 = os.path.join(OUTPUT_DIR, "Moodm_Replay_Storyboard_Overview.png")
story_out2 = os.path.join(ARTIFACT_DIR, "Moodm_Replay_Storyboard_Overview.png")
sheet.save(story_out1, "PNG")
sheet.save(story_out2, "PNG")
print("Saved storyboard overview to:", story_out1)

print("ALL IMAGES RENDERED SUCCESSFULLY!")
