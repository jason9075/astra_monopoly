"""Warren Buffett, with a white side part and his oversized square spectacles."""
from math import cos, pi, sin, sqrt, tau

PAL.update({name: _lin(colour) for name, colour in {
    "HairBuffett": "#e5e3de", "SilverBuffett": "#c9c9c8", "WispBuffett": "#faf8f1",
    "FrameBuffett": "#372e2c", "PinBuffett": "#c4ac86", "SmileBuffett": "#996153",
    "SuitBuffett": "#62656b", "LapelBuffett": "#777a80", "ShirtBuffett": "#eef3f8",
    "CollarBuffett": "#fffcf7",
    "TieBuffett": "#923344", "StripeBuffett": "#e6b58b",
}.items()})


def _mesh(name, vertices, faces, material):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    return _finish(obj, material, True, name)


def _stroke(name, points, radius, material, loop=False):
    curve = bpy.data.curves.new(name, 'CURVE')
    curve.dimensions = '3D'
    curve.resolution_u = 3
    curve.bevel_depth = radius
    curve.bevel_resolution = 1
    path = curve.splines.new('BEZIER')
    path.bezier_points.add(len(points) - 1)
    for p, (x, y, z, width) in zip(path.bezier_points, points):
        p.co = (x, y, z)
        p.radius = width
        p.handle_left_type = p.handle_right_type = 'AUTO'
    path.use_cyclic_u = loop
    obj = bpy.data.objects.new(name, curve)
    bpy.context.collection.objects.link(obj)
    _finish(obj, material, False, name)


def _hair():
    # The fringe is high in front, dipping to soft points just ahead of the ears.
    verts, faces = [], []
    sides = 48
    for row in range(10):
        for i in range(sides):
            a = tau*i/sides
            edge = 1.56 - 1.11*max(0, cos(a)) + .43*max(0, -cos(a))
            edge += .12*sin(2*a) + .012*cos(9*a)
            polar = max(.003, min(1, row/8)*edge)
            radius = .370 if row < 9 else .348
            verts.append((radius*sin(polar)*sin(a), -radius*sin(polar)*cos(a),
                          .86 + radius*cos(polar)))
            if row:
                k, h = row*sides+i, row*sides+(i+1) % sides
                faces.append((k-sides, k, h, h-sides))
    faces.append(tuple(range(sides)))
    _mesh("Fine silver side hair", verts, faces, "SilverBuffett")

    # Flat tapered locks sweep from the part across the crown. Their fine ends
    # dip below the hairline and leave little slivers of forehead between them.
    for lock, colour in enumerate(("HairBuffett", "WispBuffett", "HairBuffett",
                                   "WispBuffett", "HairBuffett", "HairBuffett")):
        verts, faces = [], []
        for j in range(21):
            t = j/20
            start = -1.34 + .032*lock
            across = start + (.92 + .039*lock - start)*t
            spread = .063 + .166*sin(pi*t)**.8
            angle = .66 + .78*t + .29*sin(pi*t) + lock*spread
            width = (.057 + .018*lock)*(.02 + .98*sin(pi*t)**.62)
            for k in range(5):
                edge = (k-2)/2
                v = angle + edge*width
                r = .358 + .016*sin(pi*t)**.33 + .012*(1-edge*edge)*sin(pi*t)
                verts.append((r*sin(across), -r*cos(across)*cos(v),
                              .86 + r*cos(across)*sin(v)))
                if j and k:
                    n = len(verts)-1
                    faces.append((n-6, n-1, n, n-5))
        _mesh("Swept white lock", verts, faces, colour)


def _face_y(x, z):
    return -sqrt(.36**2 - x*x - (z-.86)**2)


def _face():
    rim = [(.029, .885), (.042, .908), (.151, .917), (.265, .910),
           (.272, .888), (.252, .798), (.228, .779), (.092, .776),
           (.056, .790), (.033, .843)]
    for side in (-1, 1):
        sphere(.052, (side*.352, .002, .845), "Skin", scale=(.67, .76, 1.12),
               seg=12, rings=7)
        _stroke("Tortoiseshell rim",
                [(side*x, -.384 + .91*x*x, z, 1.32 if z > .884 else .88)
                 for x, z in rim], .014, "FrameBuffett", True)
        _stroke("Spectacle arm", [(side*.266, -.316, .894, 1.3),
                                  (side*.314, -.215, .895, 1.05),
                                  (side*.362, -.052, .885, .90),
                                  (side*.369, .047, .857, .55)], .012, "FrameBuffett")
        sphere(.005, (side*.251, -.340, .902), "PinBuffett", seg=8, rings=4)
        sphere(.008, (side*.12-.008, -.365, .854), "Dot", seg=8, rings=4)
        # Two overlapping tufts give the brows a feathered outer end.
        for outline, colour, radius in [
            ([(.047, .966, .45), (.097, .983, 1.15), (.153, .985, 1.0),
              (.199, .976, .65), (.224, .959, .10)], "HairBuffett", .021),
            ([(.072, .978, .15), (.131, .998, .8), (.174, .991, .72),
              (.213, .980, .10)], "WispBuffett", .013),
        ]:
            _stroke("White eyebrow", [(side*x, _face_y(x, z)-.010, z, w)
                                      for x, z, w in outline], radius, colour)
    _stroke("Keyhole bridge", [(-.032, -.383, .873, 1), (0, -.390, .885, 1.05),
                               (.032, -.383, .873, 1)], .012, "FrameBuffett")
    sphere(.042, (0, -.355, .803), "Skin", scale=(1.12, .95, .83), seg=12, rings=7)
    smile = [(-.110, .740, .18), (-.074, .716, .85), (0, .699, 1),
             (.065, .712, .88), (.107, .739, .20)]
    _stroke("Smile", [(x, _face_y(x, z)-.003, z, w) for x, z, w in smile],
            .010, "SmileBuffett")


def _suit():
    # The shirt, lapels and striped silk share a curved front so they follow
    # the belly all the way to the button without floating off the chest.
    rows = [(.20, -.211, .008, .014), (.26, -.232, .023, .055),
            (.33, -.235, .059, .099), (.416, -.218, .095, .155),
            (.449, -.205, .105, .133), (.467, -.196, .108, .158),
            (.510, -.169, .101, .134), (.535, -.147, .081, .101)]

    def cloth(x, y, z, lift):
        return (x, y + 1.45*x*x - lift, z)

    for side in (-1, 1):
        for lapel, material in ((False, "ShirtBuffett"), (True, "LapelBuffett")):
            verts = []
            for z, y, inside, outside in rows:
                limits = (inside, outside) if lapel else (0, inside)
                for x in sorted(side*v for v in limits):
                    verts.append(cloth(x, y, z, .007 if lapel else .002))
            _mesh("Notched lapel" if lapel else "Shirtfront", verts,
                  [(i, i+1, i+3, i+2) for i in range(0, len(verts)-2, 2)], material)
        collar = [(side*.006, -.201, .499), (side*.077, -.169, .527),
                  (side*.089, -.177, .504), (side*.052, -.211, .463)]
        _mesh("Collar point", collar, [(3, 2, 1, 0) if side > 0 else (0, 1, 2, 3)],
              "CollarBuffett")

    # A single continuous tie blade with woven diagonal bands.
    verts, faces, bands = [], [], []
    for z, y, w, slant, stripe in [
        (.246, -.235, .001, 0, False), (.275, -.239, .028, .008, False),
        (.303, -.242, .029, .009, True), (.315, -.243, .029, .009, False),
        (.365, -.237, .025, .008, True), (.377, -.235, .024, .008, False),
        (.425, -.222, .021, .007, True), (.436, -.218, .020, .007, False),
        (.476, -.201, .017, 0, False),
    ]:
        i = len(verts)
        verts.extend([(-w, y, z-slant), (w, y, z+slant)])
        if i:
            faces.append((i-2, i-1, i+1, i))
        bands.append(stripe)
    blade = _mesh("Repp tie", verts, faces, "TieBuffett")
    blade.data.materials.append(mat("StripeBuffett"))
    for face, stripe in zip(blade.data.polygons, bands):
        face.material_index = int(stripe)
    prism([(-.033, .017), (.033, .017), (.018, -.022), (-.018, -.022)],
          .022, (0, -.199, .483), "TieBuffett", rot=(-.40, 0, 0))
    sphere(.011, (0, -.208, .197), "FrameBuffett", scale=(1, .5, 1), seg=8, rings=5)


def build():
    villager_base(hair=False, sprout=False)
    for obj in _built:
        if obj.data.materials[0].name == "Body":
            obj.data.materials[0] = mat("SuitBuffett")
            if obj.name.startswith(("ArmL", "ArmR")):
                obj.data.materials.append(mat("ShirtBuffett"))
                obj.data.materials.append(mat("Skin"))
                for face in obj.data.polygons:
                    if face.center.z < -.048:
                        face.material_index = 2
                    elif face.center.z < -.030:
                        face.material_index = 1
    _suit()
    _hair()
    _face()
