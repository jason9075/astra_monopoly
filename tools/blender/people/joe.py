"""Joe's short, brushed-forward crop and champagne wire glasses."""

from math import cos, exp, pi, sin, sqrt

PAL["HairJoe"] = _lin("#211d1d")
PAL["BrowJoe"] = _lin("#443634")
PAL["WireJoe"] = _lin("#cbb89d")
PAL["LipJoe"] = _lin("#a16e65")


def crop():
    # Follow the skull from an off-centre crown down to the nape. Each
    # section is a broad, gently ridged lock ending in a small fringe point.
    widths = (1.10, .85, 1.05, .95, 1.2, .9, 1.05, 1.15, .85, 1.10,
              1.0, 1.15, .95, .85, 1.15, 1.0, .85, 1.15, .8, 1.0)
    tips = (.055, .085, .045, .075, .05, .04, .025, .035, .025, .035,
            .025, .03, .035, .03, .045, .055, .07, .045, .095, .06)
    sections = []
    total_width = sum(widths)
    start = -.1
    for width, tip in zip(widths, tips):
        span = 2 * pi * width / total_width
        for fraction, ridge in ((0, 0), (.30, .65), (.70, 1)):
            angle = start + fraction * span
            front = max(0, cos(angle))
            hem = 1.66 - .70 * front ** 1.6 + .24 * max(0, -cos(angle))
            temple = abs((angle + pi) % (2 * pi) - pi)
            hem -= .16 * exp(-((temple - 1.56) / .28) ** 2)
            hem += tip * ridge + .11 * exp(-((angle % (2 * pi) - 5.55) / .42) ** 2)
            sections.append((angle, hem, ridge))
        start += span

    vertices = [(.048, .027, 1.262)]
    faces = []
    count = len(sections)
    for row, t in enumerate((.16, .33, .51, .69, .85, .97, 1, 1.008)):
        for angle, hem, ridge in sections:
            polar = t * hem
            # Comb the front diagonally from the crown toward the left temple.
            azimuth = angle + .38 * (1 - t) - .19 * t ** 2 * max(0, cos(angle))
            radius = .378 + .010 * ridge * sin(pi * t * .78)
            if row == 6:
                radius -= .008
            if row == 7:
                radius -= .034  # turn the lower edge back into the head
            x = radius * sin(polar) * sin(azimuth) + .048 * (1 - t) ** 2
            y = -radius * sin(polar) * cos(azimuth) + .027 * (1 - t) ** 2
            z = .86 + (.402 + .008 * ridge * sin(pi * t)) * cos(polar)
            vertices.append((x, y, z))
        first = 1 + row * count
        for i in range(count):
            a, b = first + i, first + (i + 1) % count
            if row:
                faces.append((a - count, a, b, b - count))
            else:
                faces.append((0, a, b))
    mesh = bpy.data.meshes.new("Combed crop")
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    obj = bpy.data.objects.new("Combed crop", mesh)
    bpy.context.collection.objects.link(obj)
    _finish(obj, "HairJoe", True, None)


def stroke(name, points, radius, material, closed=False, taper=None):
    curve = bpy.data.curves.new(name, "CURVE")
    curve.dimensions = "3D"
    curve.bevel_depth = radius
    curve.bevel_resolution = 1
    curve.use_fill_caps = True
    spline = curve.splines.new("BEZIER")
    spline.bezier_points.add(len(points) - 1)
    for i, (point, position) in enumerate(zip(spline.bezier_points, points)):
        point.co = position
        point.handle_left_type = point.handle_right_type = "AUTO"
        if taper:
            point.radius = taper[i]
    spline.resolution_u = 4
    spline.use_cyclic_u = closed
    obj = bpy.data.objects.new(name, curve)
    bpy.context.collection.objects.link(obj)
    curve.materials.append(mat(material))
    _built.append(obj)


def face_y(x, z):
    return -sqrt(.36 ** 2 - x ** 2 - (z - .86) ** 2)


def spectacles():
    # Broad upper rim, softly squared corners, slightly narrower at the cheek.
    outline = ((.033, .897), (.082, .918), (.205, .917), (.258, .905),
               (.266, .865), (.254, .800), (.228, .769), (.144, .762),
               (.063, .770), (.039, .800), (.030, .855))
    for side in (-1, 1):
        rim = [(side * x, -.384 + .95 * x*x, z) for x, z in outline]
        stroke("Lens rim", rim, .0065, "WireJoe", closed=True)
        arm = ((.266, -.317, .878), (.296, -.275, .879), (.344, -.174, .874),
               (.367, -.060, .864), (.367, -.008, .845))
        stroke("Temple", [(side*x, y, z) for x, y, z in arm], .007, "WireJoe")
    stroke("Raised bridge", [(-.031, -.382, .873), (0, -.389, .884),
                             (.031, -.382, .873)], .0075, "WireJoe")
    metal = mat("WireJoe").node_tree.nodes.get("Principled BSDF")
    metal.inputs["Metallic"].default_value = .58
    metal.inputs["Roughness"].default_value = .35


def build():
    villager_base(hair=False, sprout=False)
    crop()
    for side in (-1, 1):
        sphere(.055, (side * .35, -.018, .837), "Skin", scale=(.56, .72, .97),
               seg=12, rings=8)
        brow = ((.060, .951), (.101, .964), (.147, .971), (.181, .964), (.212, .948))
        stroke("Tapered brow", [(side*x, face_y(x, z) - .005, z) for x, z in brow],
               .0115, "BrowJoe", taper=(.48, 1, .95, .71, .18))
    sphere(.037, (0, -.355, .802), "Skin", scale=(1.08, .83, .85), seg=12, rings=8)
    mouth = ((-.059, .704), (-.028, .700), (0, .699), (.029, .700), (.058, .705))
    stroke("Closed smile", [(x, face_y(x, z) - .003, z) for x, z in mouth],
           .0058, "LipJoe", taper=(.2, .9, 1, .9, .2))
    spectacles()
