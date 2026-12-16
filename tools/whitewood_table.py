#!/usr/bin/env python3
"""Builds the whitewood example table from Dark Chaos 3 (a GLF table with a Spike 2 VR cabinet),
as an exploded table folder.

  tools/whitewood_table.py [--autoplay] /path/to/VPinballX_BGFX.app "/path/to/Dark Chaos 3.0.vpx" [<out folder>]

The output defaults to examples/whitewood/table, with table.ini next to it. Dark Chaos keeps its
lower playfield (flippers, slingshots, inlanes and outlanes, the 5 ball GLF trough, the bottom of
the shooter lane) and its VR cabinet; everything else goes, including every baked visual, and the
upper playfield becomes a plain arch with a full length shooter lane. The parts that are left are
drawn as plain VPX parts on a bare maple playfield. The
cabinet gets plain maple art (tools/assets/whitewood), and the table gets a centre spinner, a mini
display, the screens, GLF's collections and the table folder's own script.vbs. --autoplay adds a
timer that plays a game by itself, for unattended checks.
"""
import json
import math
import pathlib
import shutil
import subprocess
import sys
import tempfile

ROOT = pathlib.Path(__file__).resolve().parent.parent
SCRIPT = ROOT / 'examples/whitewood/table/script.vbs'
ART = ROOT / 'tools/assets/whitewood'

KEEP = {
    'LeftFlipper', 'RightFlipper', 's_LeftSlingshot', 's_RightSlingshot',
    'RubberBand001', 'RubberBand002', 'RubberBand005', 'RubberBand006',
    'zCol_Rubber_leftsling', 'zCol_Rubber_rightsling', 'zCol_Rubber_TrustPost',
    'zCol_Rubber_Post001', 'zCol_Rubber_Post002', 'zCol_Rubber_Post005', 'zCol_Rubber_Post006',
    'zCol_Rubber_Post007', 'zCol_Rubber_Post008', 'zCol_Rubber_Post009', 'zCol_Rubber_Post010',
    'zCol_Rubber_Peg001', 'zCol_Rubber_Peg002', 'zCol_Rubber_Peg003', 'zCol_Rubber_Peg010',
    'Wall5', 'Wall7', 'Wall018', 'Wall019', 'Wall020', 'PFwall',
    'Wall78', 'Wall001', 'Wall15', 'Wall5top', 'Wall5bottom', '100h', '130h', '55h', '75h', '90h',
    'PlungerLine', 'Plunger', 'Gate1', 'Drain', 'swTrough1', 'swTrough2', 'swTrough3', 'swTrough4', 'swTrough5',
    's_LeftInlane', 's_RightInlane', 's_LeftOutlane', 's_RightOutlane', 's_Plunger1', 's_Spinner', 'Glf_GameTimer',
    'Main', 'Rubbers_and_Posts', 'Blocker_Walls', 'Timers', 'VR_Cab_Layer', 'DMD',
    'PinCab_Backbox', 'PinCab_Backglass', 'PinCab_Blades', 'PinCab_Cabinet', 'PinCab_CoinDoor', 'PinCab_CoinDoorTrim',
    'PinCab_CoinInsertsOpen', 'PinCab_DMD', 'PinCab_Fittings', 'PinCab_FlipBlade', 'PinCab_FlipperButtonLeft',
    'PinCab_FlipperButtonRight', 'PinCab_FlipperButtonRings', 'PinCab_KeyShake', 'PinCab_LegsBack', 'PinCab_LegsFront',
    'PinCab_Metals', 'PinCab_PlungerHousing', 'PinCab_Rails', 'PinCab_Railscrews', 'PinCab_Shooter',
    'PinCab_StartButton', 'PinCab_StartButton2', 'PinCab_StartButtonOuter', 'PinCab_StartButtonOuter2',
}
RENAME = {
    's_LeftSlingshot': 's_left_sling', 's_RightSlingshot': 's_right_sling', 's_Plunger1': 's_plunger', 's_Spinner': 's_spinner',
    's_LeftInlane': 's_left_inlane', 's_RightInlane': 's_right_inlane', 's_LeftOutlane': 's_left_outlane', 's_RightOutlane': 's_right_outlane',
    'DMD': 'ScreenBackbox',
}
STYLE = {
    'Wall5': 'Plastic White', 'Wall7': 'Plastic White',
    'Wall5top': 'Plastic White', 'Wall5bottom': 'Plastic White', 'Wall15': 'Plastic White',
}
RUBBERS = ['RubberBand001', 'RubberBand002', 'RubberBand005', 'RubberBand006']
SHOW = ['LeftFlipper', 'RightFlipper', 's_spinner', 'Gate1', 'PlungerLine']
RENDERING = ['AO_scale', 'SSR_scale', 'backdrop_image_0', 'ball_image', 'ball_image_decal', 'ball_playfield_reflection_strength',
             'bloom_strength', 'color_backdrop', 'default_bulb_intensity_scale_on_ball', 'enable_AO', 'enable_SSR', 'env_image',
             'global_emission_scale', 'image', 'image_color_grade', 'light_emission', 'playfield_material']
COLLECTIONS = {
    'glf_lights': ['l_backbox'],
    'glf_switches': ['s_plunger', 's_left_inlane', 's_right_inlane', 's_left_outlane', 's_right_outlane'],
    'glf_slingshots': ['s_left_sling', 's_right_sling'],
    'glf_spinners': ['s_spinner'],
}
SPINNER_AT = (476.0, 880.0)
VIEW = {'Mode': 1, 'LookAt': 20.0, 'FOV': 42.0, 'Layback': 0.0, 'ScaleX': 1.0, 'ScaleY': 1.0, 'ScaleZ': 1.0,
        'PlayerX': 0.0, 'PlayerY': 2800.0, 'PlayerZ': 2400.0, 'HOfs': 0.0, 'VOfs': 25.0, 'Rotation': 0.0}
ARCH = {'left': 12.0, 'right': 940.94, 'top': 12.0, 'width': 952.94, 'bottom': 2116.0, 'back': -175.0, 'lane': (846.0, 868.0), 'lane_top': 520.0, 'rail': 12.0}
APRON = {
    'ApronLeft': [(0, 2116), (417, 2116), (417, 2089), (319, 1936), (23, 1732), (0, 1738)],
    'ApronRight': [(459, 2116), (869, 2116), (869, 1751), (856, 1749), (435, 2000), (441, 2011), (459, 2081)],
}
BACKGLASS = {'center': (470.65, -97.5, 1329.85), 'size': (1215.9, 719.3), 'tilt': 3.33}
MINI = {'center': (250, 560), 'panel': (130, 20, 200), 'screen': (100, 167), 'tilt': 25.0, 'height': 150.0, 'post': (24, 24), 'foot': (80, 60, 6)}

AUTOPLAY = r'''
Dim AutoplayStep, AutoplaySpins, AutoplayPull
Sub Autoplay_Timer()
	AutoplayStep = AutoplayStep + 1
	If AutoplayStep = 120 Then Glf_KeyDown StartGameKey
	If AutoplayStep = 121 Then Glf_KeyUp StartGameKey
	If AutoplayPull > 0 Then
		AutoplayPull = AutoplayPull - 1
		If AutoplayPull = 0 Then Plunger.Fire
		Exit Sub
	End If
	If Not glf_gameStarted Then Exit Sub
	Dim b, waiting : waiting = False
	For Each b In GetBalls
		If b.X > 870 And b.Y > 1800 Then waiting = True
	Next
	If Not waiting Then Exit Sub
	If AutoplaySpins < 20 Then
	ElseIf AutoplaySpins < 45 Then
		DispatchPinEvent "s_spinner_active", Null
	ElseIf AutoplaySpins = 45 Then
		DispatchPinEvent "s_left_sling_active", Null
	ElseIf AutoplaySpins < 105 Then
	Else
		Plunger.Pullback
		AutoplayPull = 20
	End If
	AutoplaySpins = AutoplaySpins + 1
End Sub
'''


def find_binary(app):
    app = pathlib.Path(app)
    if app.suffix == '.app':
        return app / 'Contents/MacOS' / app.stem, app / 'Contents/Resources/assets'
    return app, app.parent / 'assets'


def read(path):
    return json.loads(path.read_text())


def write(path, data):
    path.write_text(json.dumps(data, indent=2))


def convert(binary, vpx, folder):
    with tempfile.TemporaryDirectory() as tmp:
        pack = pathlib.Path(tmp) / 'table.vpz'
        subprocess.run([str(binary), '-Convert', str(vpx), str(pack)], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        if pack.is_dir():
            shutil.copytree(pack, folder)
        else:
            shutil.unpack_archive(pack, folder, 'zip')


def prune(table, manifest):
    for f in list((table / 'parts').glob('*.json')):
        if f.stem not in KEEP:
            f.unlink()
    manifest['parts'] = [p for p in manifest['parts'] if p in KEEP]
    for f in (table / 'collections').glob('*.json'):
        f.unlink()
    manifest['collections'] = []
    for old, new in RENAME.items():
        (table / 'parts' / f'{old}.json').rename(table / 'parts' / f'{new}.json')
        manifest['parts'] = [new if p == old else p for p in manifest['parts']]
    for f in (table / 'parts').glob('*.json'):
        part = read(f)
        part.update(ui_locked=False, ui_visible=True)
        write(f, part)


def style(table):
    for name, material in STYLE.items():
        part = read(table / 'parts' / f'{name}.json')
        part.update(visible=True, side_visible=True, top_material=material, side_material=material)
        write(table / 'parts' / f'{name}.json', part)
    for name in RUBBERS:
        part = read(table / 'parts' / f'{name}.json')
        part.update(visible=True, side_visible=True, top_material='Plastic White', side_material='Rubber Black')
        write(table / 'parts' / f'{name}.json', part)
    for name in SHOW + [f.stem for f in (table / 'parts').glob('zCol_Rubber_*.json')]:
        part = read(table / 'parts' / f'{name}.json')
        part['visible'] = True
        if name.startswith('zCol_Rubber_'):
            part['material'] = 'Rubber White'
        write(table / 'parts' / f'{name}.json', part)
    spinner = read(table / 'parts/s_spinner.json')
    spinner.update(center={'x': SPINNER_AT[0], 'y': SPINNER_AT[1]}, show_bracket=True, material='Metal')
    write(table / 'parts/s_spinner.json', spinner)
    template = read(table / 'parts/Wall78.json')
    for name, points in APRON.items():
        apron = dict(template)
        apron.update(ui_visible=True, ui_locked=False, visible=True, side_visible=True, collidable=False, height_top=60.0, height_bottom=0.0, top_material='Plastic White', side_material='Plastic White', part_group='Main')
        apron['dragpoints'] = [dict(template['dragpoints'][0], center={'x': float(x), 'y': float(y)}, smooth=False) for x, y in points]
        write(table / 'parts' / f'{name}.json', apron)
    return list(APRON)


def arch(table, wall_template):
    left, right, top = ARCH['left'], ARCH['right'], ARCH['top']
    radius = (right - left) / 2
    cx, cy = left + radius, top + radius
    curve = [(cx - radius * math.cos(math.radians(a)), cy - radius * math.sin(math.radians(a))) for a in range(0, 181, 6)]
    line = [(left, 1332.0), (84.0, 1232.0), (104.0, 1227.0), (31.0, 1069.0), (left, cy)] + curve[1:] + [(right, ARCH['bottom'])]
    guide = [(0.0, 0.0), (0.0, 1332.0)] + line + [(ARCH['width'], ARCH['bottom']), (ARCH['width'], 0.0)]
    lx0, lx1 = ARCH['lane']
    lane = [(lx0, ARCH['lane_top']), (lx0, 1433.0), (lx1, 1433.0), (lx1, ARCH['lane_top'])]
    back = [(0.0, ARCH['back']), (0.0, 0.0), (ARCH['width'], 0.0), (ARCH['width'], ARCH['back'])]
    names = []
    for name, points in (('ArchGuide', guide), ('ShooterLaneGuide', lane), ('ArchRail', band(line, ARCH['rail'])), ('PlayfieldBack', back)):
        wall = dict(wall_template)
        wall.update(visible=True, side_visible=True, collidable=True, top_material='Plastic White', side_material='Plastic White', part_group='Main', ui_visible=True, ui_locked=False)
        wall['dragpoints'] = [dict(wall_template['dragpoints'][0], center={'x': float(x), 'y': float(y)}, smooth=False) for x, y in points]
        if name == 'ArchGuide':
            wall.update(visible=False, side_visible=False)
        if name == 'ArchRail':
            wall.update(collidable=False, height_top=40.0)
        if name == 'PlayfieldBack':
            wall.update(collidable=False, side_visible=False, height_top=0.0, height_bottom=0.0, image='Playfield Maple', top_material='Playfield')
        write(table / 'parts' / f'{name}.json', wall)
        names.append(name)
    return names


def band(line, width):
    normals = []
    for i in range(len(line)):
        a, b = line[max(i - 1, 0)], line[min(i + 1, len(line) - 1)]
        dx, dy = b[0] - a[0], b[1] - a[1]
        length = math.hypot(dx, dy) or 1.0
        normals.append((dy / length, -dx / length))
    outer = [(x + nx * width, y + ny * width) for (x, y), (nx, ny) in zip(line, normals)]
    return line + outer[::-1]


def rendering(table, manifest, blank):
    source = read(blank / 'table.json')
    for key in RENDERING:
        manifest[key] = source.get(key, '')
    manifest.update(author='', description='', rules='', table_name='Whitewood', table_version='1.0', release_date='', web_site='', tablelocked=0)
    for name in {manifest['image'], manifest['env_image'], manifest['ball_image'], manifest['ball_image_decal'], manifest['image_color_grade']}:
        for f in (blank / 'images').glob(f'{name}.*'):
            shutil.copy(f, table / 'images' / f.name)
    shutil.copy(blank / 'materials/Playfield.json', table / 'materials/Playfield.json')
    if 'Playfield' not in manifest['materials']:
        manifest['materials'].append('Playfield')


def cabinet(table):
    for f in ART.iterdir():
        shutil.copy(f, table / 'images' / f.name)
    group = read(table / 'parts/VR_Cab_Layer.json')
    group['player_mode_visibility_mask'] = 65529
    write(table / 'parts/VR_Cab_Layer.json', group)
    for f in (table / 'parts').glob('Pin[Cc]ab_*.json'):
        part = read(f)
        part['visible'] = True
        write(f, part)
    backglass = read(table / 'parts/PinCab_Backglass.json')
    backglass.update(image='PinCab_BackglassImage', material='Plastic Black')
    write(table / 'parts/PinCab_Backglass.json', backglass)
    screen = read(table / 'parts/ScreenBackbox.json')
    screen.update(visible=True, image_src_link='ctrl://jsmedia/display?id=0', render_mode=2, modulate_vs_add=0.0, alpha=100, filter_type=2)
    write(table / 'parts/ScreenBackbox.json', screen)


def slim(table, manifest):
    text = json.dumps(manifest) + ''.join(p.read_text() for p in (table / 'parts').glob('*.json'))
    materials = {m.stem for m in (table / 'materials').glob('*.json') if f'"{m.stem}"' in text}
    text += ''.join((table / 'materials' / f'{m}.json').read_text() for m in materials)
    for folder in ('images', 'meshes', 'sounds', 'materials'):
        for f in list((table / folder).iterdir()):
            stem = f.name.rsplit('.', 1)[0]
            used = stem in materials if folder == 'materials' else f'"{stem}"' in text or f'"{folder}/{f.name}"' in text
            if not used:
                f.unlink()
    manifest['materials'] = [m for m in manifest['materials'] if m in materials]


def add_timer(table, template, name, interval):
    timer = dict(template)
    timer.update(timer_interval=interval, timer_enabled=True, part_group='', named_layer='Layer_1')
    write(table / f'parts/{name}.json', timer)
    return name


def screen(table, template, name, display_id, center, size, height, rotation_x=0.0):
    flasher = dict(template)
    cx, cy = center
    w, h = size
    flasher.update(image='', render_mode=2, image_src_link=f'ctrl://jsmedia/display?id={display_id}', part_group='', named_layer='Layer_1',
                   height=height, modulate_vs_add=0.0, rotation_x=rotation_x, rotation_y=0.0, rotation_z=0.0, desktop_backdrop=False,
                   visible=True, ui_locked=False, ui_visible=True)
    flasher['dragpoints'] = [dict(p) for p in template['dragpoints']]
    corners = [(cx - w / 2, cy - h / 2), (cx - w / 2, cy + h / 2), (cx + w / 2, cy + h / 2), (cx + w / 2, cy - h / 2)]
    for point, (x, y) in zip(flasher['dragpoints'], corners):
        point['center'] = {'x': float(x), 'y': float(y)}
    write(table / f'parts/{name}.json', flasher)
    return name


def backbox_lights(table, light_template, flasher_template):
    (cx, cy, cz), (w, h), tilt = BACKGLASS['center'], BACKGLASS['size'], BACKGLASS['tilt']
    light = dict(light_template)
    light.update(center={'x': cx, 'y': -150.0}, visible=False, show_bulb_mesh=False, state=0.0, color=0, part_group='', named_layer='Layer_1', ui_locked=False, ui_visible=True)
    light['dragpoints'] = [dict(p, center={'x': p['center']['x'] - light_template['center']['x'] + cx, 'y': p['center']['y'] - light_template['center']['y'] - 150.0}) for p in light_template['dragpoints']]
    write(table / 'parts/l_backbox.json', light)
    glass = dict(flasher_template)
    glass.update(image='PinCab_BackglassImage', render_mode=0, alignment=1, add_blend=0, filter_type=0, color=0, alpha=100, height=cz, rotation_x=-90.0 + tilt, rotation_y=0.0, rotation_z=0.0,
                 part_group='VR_Cab_Layer', named_layer='VR_Cab_Layer', visible=True, ui_locked=False, ui_visible=True)
    corners = [(cx - w / 2, cy - h / 2), (cx - w / 2, cy + h / 2), (cx + w / 2, cy + h / 2), (cx + w / 2, cy - h / 2)]
    glass['dragpoints'] = [dict(p, center={'x': float(x), 'y': float(y)}) for p, (x, y) in zip(flasher_template['dragpoints'], corners)]
    write(table / 'parts/LM_l_backbox_glass.json', glass)
    return ['l_backbox', 'LM_l_backbox_glass']


def mini_display(table, template, flasher):
    (cx, cy), (w, d, h), (sw, sh), tilt, zc = MINI['center'], MINI['panel'], MINI['screen'], MINI['tilt'], MINI['height']
    a = math.radians(tilt)

    def box(name, center, size, material, rot=0.0, color=0x101010):
        part = dict(template)
        part.update(use_mesh=False, sides=4, mesh_file='', image='', material=material, color=color, side_color=color, collidable=True, toy=False,
                    visible=True, static_rendering=True, part_group='', named_layer='Layer_1', ui_locked=False, ui_visible=True,
                    prim_rot1_x=rot, prim_rot1_y=0.0, prim_rot1_z=0.0, prim_rot2_x=0.0, prim_rot2_y=0.0, prim_rot2_z=0.0,
                    position={'x': float(center[0]), 'y': float(center[1]), 'z': float(center[2]), 'w': 0.0},
                    size={'x': float(size[0]), 'y': float(size[1]), 'z': float(size[2]), 'w': 0.0})
        part.pop('mesh', None)
        write(table / f'parts/{name}.json', part)
        return name

    (pw, pd), (fw, fd, fh) = MINI['post'], MINI['foot']
    post_y = cy - (d / 2 + pd / 2) * math.cos(a)
    post_top = zc - (d / 2 + pd / 2) * math.sin(a)
    names = [
        box('MiniDisplayBox', (cx, cy, zc), (w, d, h), 'Plastic Black', rot=tilt),
        box('MiniDisplayPost', (cx, post_y, post_top / 2), (pw, pd, post_top), 'Metal', color=0x909090),
        box('MiniDisplayFoot', (cx, post_y, fh / 2), (fw, fd, fh), 'Metal', color=0x909090),
    ]
    out, up = d / 2 + 1, 10
    sy = cy + out * math.cos(a) - up * math.sin(a)
    sz = zc + out * math.sin(a) + up * math.cos(a)
    return names + [screen(table, flasher, 'ScreenMini', 1, (cx, sy), (sw, sh), sz, rotation_x=-90.0 + tilt)]


def main():
    args = sys.argv[1:]
    autoplay = '--autoplay' in args
    args = [a for a in args if not a.startswith('--')]
    if len(args) not in (2, 3):
        sys.exit(__doc__)
    binary, assets = find_binary(args[0])
    darkchaos = pathlib.Path(args[1])
    table = pathlib.Path(args[2] if len(args) == 3 else ROOT / 'examples/whitewood/table')
    blank = assets / 'blankTable.vpz'
    script = SCRIPT.read_text()
    if table.exists():
        shutil.rmtree(table)
    convert(binary, darkchaos, table)

    manifest = read(table / 'table.json')
    flasher = read(blank / 'parts/AngleProtractor.json')
    timer = read(blank / 'parts/BallShadowUpdate.json')
    light = read(blank / 'parts/gi1.json')
    primitive = read(blank / 'parts/Primitive1.json')
    wall_template = read(table / 'parts/Wall003.json')
    prune(table, manifest)
    manifest['parts'] += arch(table, wall_template)
    manifest['parts'] += style(table)
    rendering(table, manifest, blank)
    cabinet(table)
    shutil.copy(blank / 'materials/Plastic Black.json', table / 'materials/Plastic Black.json')
    if 'Plastic Black' not in manifest['materials']:
        manifest['materials'].append('Plastic Black')
    manifest['parts'] += mini_display(table, primitive, flasher)
    manifest['parts'] += backbox_lights(table, light, flasher)
    if autoplay:
        manifest['parts'].append(add_timer(table, timer, 'Autoplay', 50))
    for name, parts in COLLECTIONS.items():
        write(table / 'collections' / f'{name}.json', {'$type': 'collection', 'parts': parts, 'fire_events': False, 'stop_single_events': False, 'group_elements': False})
    manifest['collections'] = list(COLLECTIONS)
    slim(table, manifest)
    write(table / 'table.json', manifest)

    info = read(table / 'manifest.json')
    info.update(name='Whitewood', description='A first homebrew machine stripped back from Dark Chaos 3: two flippers, two slingshots and a spinner, rules in GLF, screens and sound from JS Media')
    write(table / 'manifest.json', info)

    (table / 'script.vbs').write_text(script + (AUTOPLAY if autoplay else ''))
    view = ''.join(f'ViewDT{key} = {value}\n' for key, value in VIEW.items())
    (table.parent / f'{table.name}.ini').write_text('[Plugin.JSMedia]\nEnable = 1\n\n[TableOption]\nGlf_Backbox_Control_Protocol = 1\n\n'
                                                   '[ScoreView]\nScoreViewOutput = 0\n\n[TableOverride]\n' + view)


if __name__ == '__main__':
    main()
