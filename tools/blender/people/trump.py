"""Donald Trump with a swept golden forelock and a long silk tie."""
from math import acos, cos, pi, sin, sqrt, tau

PAL.update({name: _lin(colour) for name, colour in {
    "HairTrump": "#dfb676", "ForelockTrump": "#f2cd87", "BrowTrump": "#b88e61",
    "SkinTrump": "#efbb96", "CheekTrump": "#e9a58e", "SmileTrump": "#9a5e50",
    "SuitTrump": "#233953", "LapelTrump": "#354f6e", "ShirtTrump": "#fbfaf5",
    "TieTrump": "#e32933", "ShoeTrump": "#302e31",
}.items()})


def _mesh(name, verts, faces, material):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    return _finish(obj, material, True, name)


def _hair():
    # High forehead with a lower, softly scalloped edge around the ears and nape.
    verts = [(0, .045, 1.295)]
    faces = []
    count = 64
    for row in range(1, 13):
        t = min(row / 11, 1)
        for i in range(count):
            a = tau * i / count
            edge = .849 + .295 * max(0, cos(a)) - .07 * max(0, -cos(a))
            edge += .023 * sin(a * 3) + .008 * sin(a * 9)
            polar = t * acos((edge - .86) / .435)
            azimuth = a + .62 * (1 - t)
            ridge = .009 * cos(13*a + .8*sin(3*a)) * sin(pi*t*.8)
            radius = .38 + ridge - (.037 if row == 12 else 0)
            verts.append((radius*sin(polar)*sin(azimuth),
                          .045*(1-t) - radius*sin(polar)*cos(azimuth),
                          .86 + (.435 + ridge*sin(polar))*cos(polar)))
            j = 1 + (row-1)*count + i
            k = 1 + (row-1)*count + (i+1) % count
            faces.append((0, j, k) if row == 1 else (j-count, j, k, k-count))
    _mesh("Brushed-back crown", verts, faces, "HairTrump")

    # Cross sections of one broad wave. It rises from the part, rolls out over
    # the forehead, then tapers behind the opposite temple.
    sections = [
        (-.310, -.123, 1.042, .012, .014), (-.283, -.153, 1.084, .075, .058),
        (-.224, -.174, 1.141, .130, .093), (-.147, -.178, 1.181, .156, .106),
        (-.055, -.170, 1.199, .169, .111), (.045, -.153, 1.190, .179, .112),
        (.138, -.133, 1.169, .176, .109), (.214, -.102, 1.141, .165, .100),
        (.281, -.062, 1.109, .147, .088), (.329, -.009, 1.071, .116, .070),
        (.352, .055, 1.027, .078, .046), (.338, .112, .986, .012, .010),
    ]
    verts, faces = [], []
    steps = 40
    for j, (x, y, z, depth, height) in enumerate(sections):
        for i in range(steps):
            a = tau*i/steps
            # Shallow fluting follows the fold, like comb marks on a moulded toy.
            relief = 1 + .068*cos(9*a + j*.27)
            verts.append((x, y + depth*cos(a)*relief,
                          z + height*(sin(a) + .26*cos(a))*relief))
            if j:
                k, h = j*steps+i, j*steps+(i+1) % steps
                faces.append((k-steps, h-steps, h, k))
    faces.extend([tuple(reversed(range(steps))), tuple(range(len(verts)-steps, len(verts)))])
    _mesh("Rolled forelock", verts, faces, "ForelockTrump")


def _strip(name, rows, material):
    # Each row is a left/right pair. Used for fabric panels and face details.
    verts = [v for row in rows for v in row]
    faces = [(i, i+1, i+3, i+2) for i in range(0, len(verts)-2, 2)]
    return _mesh(name, verts, faces, material)


def _suit():
    # Tailored jacket over the round base, with a white inset between the lapels.
    profile = [(.105, .161, .151, .15), (.137, .200, .176, .16),
               (.235, .248, .221, .20), (.320, .257, .232, .27),
               (.395, .251, .226, .40), (.463, .228, .207, .55),
               (.514, .192, .178, .66), (.551, .144, .137, .64)]
    verts, faces = [], []
    steps = 32
    for j, (z, rx, ry, gap) in enumerate(profile):
        for i in range(steps+1):
            a = gap + (tau-2*gap)*i/steps
            verts.append((rx*sin(a), -ry*cos(a), z))
            k = len(verts)-1
            if j and i:
                faces.append((k-steps-2, k-steps-1, k, k-1))
    _mesh("Navy jacket", verts, faces, "SuitTrump")

    def fabric(angle, rx, ry, z, lift):
        return (rx*sin(angle), -ry*cos(angle)-lift, z)

    # Round the shirtfront across its width so its centre catches a soft light.
    verts, faces = [], []
    for row, (z, rx, ry, gap) in enumerate(profile):
        for i in range(9):
            verts.append(fabric(gap * (i/4 - 1), rx, ry, z, .003))
            k = len(verts)-1
            if row and i:
                faces.append((k-10, k-9, k, k-1))
    _mesh("White shirtfront", verts, faces, "ShirtTrump")

    for side in (-1, 1):
        lapel = []
        for j, (z, rx, ry, gap) in enumerate(profile):
            width = (.00, .00, .025, .12, .28, .38, .22, .05)[j]
            angles = (gap, gap+width) if side > 0 else (-gap-width, -gap)
            lapel.append([fabric(a, rx, ry, z, .013) for a in angles])
        _strip("Folded lapel", lapel[2:], "LapelTrump")
        collar = [(side*.010, -.195, .514), (side*.095, -.164, .531),
                  (side*.060, -.218, .451)]
        _mesh("Collar point", collar, [(2, 1, 0) if side > 0 else (0, 1, 2)], "ShirtTrump")

    # The blade follows the belly and hangs free below the coat opening.
    blade = [(.100, -.187, .002), (.145, -.201, .049), (.235, -.232, .043),
             (.320, -.243, .035), (.395, -.237, .028), (.475, -.219, .022)]
    _strip("Scarlet tie blade", [[(-w, y, z), (w, y, z)] for z, y, w in blade], "TieTrump")
    knot = prism([(-.039, .024), (.039, .024), (.022, -.023), (-.022, -.023)],
                 .032, (0, -.210, .482), "TieTrump", rot=(-.32, 0, 0))
    bevel = knot.modifiers.new("Rounded silk knot", "BEVEL")
    bevel.width, bevel.segments = .005, 2


def _face_strip(name, outline, material):
    rows = []
    for x, lower, upper in outline:
        rows.append([(x, -sqrt(.36**2-x*x-(z-.86)**2)-.003, z) for z in (upper, lower)])
    _strip(name, rows, material)


def build():
    villager_base(hair=False, sprout=False)
    for obj in _built:
        original = obj.data.materials[0].name
        replacement = {"Skin": "SkinTrump", "Body": "SuitTrump", "Cheek": "CheekTrump",
                       "Shoe": "ShoeTrump"}.get(original)
        if replacement:
            obj.data.materials[0] = mat(replacement)
        if original == "Cheek":
            obj.location.y += .008
            obj.scale.z *= .78
        if obj.name.startswith(("ArmL", "ArmR")):
            # Sleeve, cuff and hand all swing on the original arm node.
            obj.data.materials.append(mat("ShirtTrump"))
            obj.data.materials.append(mat("SkinTrump"))
            for face in obj.data.polygons:
                if face.center.z < -.048:
                    face.material_index = 2
                elif face.center.z < -.029:
                    face.material_index = 1

    _suit()
    _hair()
    for side in (-1, 1):
        brow = [(.054, .935, .942), (.084, .937, .954), (.130, .941, .960),
                (.165, .940, .954), (.196, .933, .937)]
        _face_strip("Blond eyebrow", sorted((side*x, lo, hi) for x, lo, hi in brow), "BrowTrump")
    sphere(.041, (0, -.351, .785), "SkinTrump", scale=(1.09, .89, .83), seg=12, rings=8)
    _face_strip("Gentle smile", [(-.079, .710, .715), (-.050, .695, .704),
                                 (-.018, .689, .699), (.018, .689, .699),
                                 (.050, .696, .705), (.079, .711, .716)], "SmileTrump")
