"""Jensen Huang in his black leather motorcycle jacket."""

from math import cos, exp, pi, sin, sqrt

PAL["HairJensen"] = _lin("#25272a")
PAL["GreyJensen"] = _lin("#959799")
PAL["FrameJensen"] = _lin("#302c29")
PAL["TeeJensen"] = _lin("#17181b")
PAL["LeatherJensen"] = _lin("#303237")
PAL["LapelJensen"] = _lin("#44464a")
PAL["ZipJensen"] = _lin("#b9b8b0")
PAL["SmileJensen"] = _lin("#965f54")


def _mesh(name, verts, faces, material):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    return _finish(obj, material, True, name)


def _stroke(name, coords, material, radius, loop=False):
    curve = bpy.data.curves.new(name, "CURVE")
    curve.dimensions = "3D"
    curve.bevel_depth = radius
    curve.bevel_resolution = 1
    curve.resolution_u = 2
    path = curve.splines.new("BEZIER")
    path.bezier_points.add(len(coords) - 1)
    for knot, (x, y, z, width) in zip(path.bezier_points, coords):
        knot.co = (x, y, z)
        knot.radius = width
        knot.handle_left_type = knot.handle_right_type = "AUTO"
    path.use_cyclic_u = loop
    obj = bpy.data.objects.new(name, curve)
    bpy.context.collection.objects.link(obj)
    # The common export step bakes the bevel into the mesh.
    _finish(obj, material, False, name)


def _scalp(u, t, offset=0):
    # Each meridian is one comb stroke, running from the forehead to the nape.
    front = .59 + .18 * exp(-((abs(u) - .72) / .24)**2)
    angle = front + (pi + .34 - front) * t
    bend = u + .18 * cos(u) * sin(pi*t)
    crest = exp(-((t - .26) / .24)**2)
    ridge = (.5 + .5*cos(25*u))**2
    radius = .369 + offset + cos(u) * (.047*crest + .012*ridge)
    return (radius*sin(bend), -radius*cos(bend)*cos(angle),
            .86 + radius*cos(bend)*sin(angle))


def _hair():
    rows, cols = 15, 64
    verts, faces = [], []
    for j in range(rows + 3):
        t = max(0, min(1, (j-1)/rows))
        inset = -.029 if j in (0, rows+2) else 0
        for i in range(cols + 1):
            u = (i/cols - .5)*pi
            verts.append(_scalp(u, t, inset))
            if i and j:
                n = len(verts)-1
                faces.append((n-cols-2, n-cols-1, n, n-1))
    _mesh("Combed crop", verts, faces, "HairJensen")

    # Flat tapered inlays follow just a few of the sculpted ridges.
    for u, width, length in [(-1.20, .048, .57), (-.74, .031, .39),
                             (.50, .023, .43), (.99, .036, .54), (1.24, .044, .50)]:
        verts, faces = [], []
        for j in range(12):
            t = j/11
            half = width*(.10 + .90*sin(pi*t)**.68)
            for edge in (u-half, u+half):
                verts.append(_scalp(edge, .012 + length*t, .0055))
            if j:
                n = 2*j
                faces.append((n-2, n-1, n+1, n))
        _mesh("Silver comb streak", verts, faces, "GreyJensen")


def _glasses():
    for side in (-1, 1):
        # The outer corners wrap back toward the hinges.
        rim = [(.027, .884), (.050, .910), (.170, .913), (.246, .903),
               (.251, .869), (.235, .806), (.192, .790), (.078, .791),
               (.050, .804), (.033, .848)]
        _stroke("Soft rectangular rim",
                [(side*x, -.388 + x*x, z, 1.18 if z > .88 else .84) for x, z in rim],
                "FrameJensen", .009, True)
        _stroke("Glasses temple", [(side*.25, -.324, .884, 1.2),
                                   (side*.30, -.237, .888, 1),
                                   (side*.356, -.104, .884, 1),
                                   (side*.367, .005, .854, .7)], "FrameJensen", .009)
    _stroke("Bridge", [(-.030, -.386, .872, 1), (0, -.392, .879, 1),
                       (.030, -.386, .872, 1)], "FrameJensen", .008)


# Rings of the cropped jacket, from its folded hem to the shoulders. The
# opening shifts to one side toward the waist, like a biker jacket's zip.
_COAT = [(.147, .187, .169, .06, -.23), (.165, .207, .183, .07, -.22),
         (.270, .256, .231, .09, -.15), (.335, .261, .239, .17, -.10),
         (.423, .247, .224, .31, -.03), (.480, .213, .193, .47, 0),
         (.527, .162, .153, .53, 0)]


def _coat_point(row, angle, lift=0):
    z, rx, ry, _, _ = row
    return ((rx+lift)*sin(angle), -(ry+lift)*cos(angle), z)


def _jacket():
    verts, faces = [], []
    steps = 36
    for j, row in enumerate(_COAT):
        gap, centre = row[3:]
        for i in range(steps+1):
            a = centre + gap + (2*pi - 2*gap)*i/steps
            verts.append(_coat_point(row, a))
            if j and i:
                n = len(verts)-1
                faces.append((n-steps-2, n-steps-1, n, n-1))
    coat = _mesh("Open biker jacket", verts, faces, "LeatherJensen")
    coat.modifiers.new("Folded edges", "SOLIDIFY").thickness = .009

    for side in (-1, 1):
        # The notched outer edges fold outward from the two front seams.
        rows = _COAT[2:]
        verts = []
        for row, spread in zip(rows, (.012, .23, .49, .22, .47)):
            gap, centre = row[3:]
            verts.extend([_coat_point(row, centre+side*gap, .010),
                          _coat_point(row, centre+side*(gap+spread), .019)])
        faces = [(i, i+1, i+3, i+2) for i in range(0, 8, 2)]
        if side < 0:
            faces = [f[::-1] for f in faces]
        lapel = _mesh("Folded lapel", verts, faces, "LapelJensen")
        lapel.modifiers.new("Leather edge", "SOLIDIFY").thickness = .006
        snap = _coat_point(rows[2], rows[2][4]+side*.63, .026)
        sphere(.009, snap, "ZipJensen", seg=8, rings=4)

    seam = [(*_coat_point(row, row[4]+row[3], .014), 1) for row in _COAT]
    _stroke("Zipper track", seam, "ZipJensen", .0045)
    x, y, z, _ = seam[3]
    box((.014, .010, .039), (x-.004, y-.009, z-.014),
        "ZipJensen", bevel=.003, rot=(0, .18, 0))


def build():
    villager_base(hair=False, sprout=False)
    for obj in _built:
        part = obj.name.split(".")[0]
        if part == "Body":
            obj.data.materials[0] = mat("TeeJensen")
        elif part in ("ArmL", "ArmR"):
            obj.data.materials[0] = mat("LeatherJensen")
            obj.data.materials.append(mat("Skin"))
            for face in obj.data.polygons:
                if face.center.z < -.045:
                    face.material_index = 1
    for material in ("LeatherJensen", "LapelJensen"):
        mat(material).node_tree.nodes.get("Principled BSDF").inputs["Roughness"].default_value = .38
    _jacket()
    _hair()
    _glasses()
    for side in (-1, 1):
        sphere(.057, (side*.349, .003, .842), "Skin", scale=(.61, .73, 1),
               seg=12, rings=7)
        sphere(.008, (side*.12-.009, -.363, .855), "Dot",
               scale=(1, .55, 1), seg=8, rings=4)
        brow = [(.054, .960, .45), (.112, .972, 1), (.172, .968, .84), (.207, .951, .22)]
        _stroke("Brow", [(side*x, -sqrt(.36**2-x*x-(z-.86)**2), z, w)
                         for x, z, w in brow], "HairJensen", .011)
    sphere(.034, (0, -.352, .794), "Skin", scale=(1.10, .85, .78), seg=12, rings=7)
    smile = [(-.096, .726, .28), (-.061, .710, .85), (0, .699, 1),
             (.056, .709, .85), (.096, .730, .28)]
    _stroke("Smile", [(x, -sqrt(.36**2-x*x-(z-.86)**2)-.002, z, w)
                      for x, z, w in smile], "SmileJensen", .009)
