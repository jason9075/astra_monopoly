"""Liv's side-parted hair falls forward over her right shoulder."""

from mathutils import Vector

PAL["HairLiv"] = _lin("#392a25")
PAL["ChestnutLiv"] = _lin("#443128")
PAL["BrowLiv"] = _lin("#523b32")
PAL["IvoryLiv"] = _lin("#f4ddc6")
PAL["SmileLiv"] = _lin("#955856")
PAL["FreckleLiv"] = _lin("#805c4a")


def _hair():
    # Each row runs from the hairline at the front, around the temple, to
    # the centre back. Both halves grow from the same front-to-back part.
    part = [(.135, -.203, 1.146), (.135, -.125, 1.192), (.122, 0, 1.218),
            (.100, .115, 1.202), (.065, .210, 1.163)]
    left = [
        part,
        [(.040, -.251, 1.161), (.006, -.149, 1.249), (-.015, 0, 1.263),
         (-.030, .153, 1.240), (.038, .302, 1.095)],
        [(-.151, -.262, 1.105), (-.205, -.165, 1.187), (-.234, 0, 1.202),
         (-.215, .195, 1.158), (.016, .382, .975)],
        [(-.264, -.245, .992), (-.330, -.159, 1.057), (-.365, .012, 1.064),
         (-.310, .249, 1.027), (.000, .399, .838)],
        [(-.279, -.247, .820), (-.361, -.157, .851), (-.402, .015, .852),
         (-.316, .252, .829), (-.016, .385, .717)],
        [(-.243, -.265, .614), (-.358, -.137, .645), (-.380, .025, .636),
         (-.302, .232, .620), (-.034, .326, .550)],
        [(-.160, -.267, .284), (-.327, -.140, .269), (-.354, -.005, .330),
         (-.281, .199, .363), (-.061, .251, .385)],
    ]
    right = [
        part,
        [(.204, -.201, 1.129), (.223, -.125, 1.171), (.233, 0, 1.183),
         (.185, .170, 1.164), left[1][-1]],
        [(.278, -.187, 1.050), (.315, -.114, 1.092), (.349, .010, 1.102),
         (.263, .222, 1.082), left[2][-1]],
        [(.317, -.158, .966), (.367, -.068, .986), (.390, .038, .990),
         (.292, .245, .967), left[3][-1]],
        [(.342, -.144, .836), (.377, -.052, .850), (.385, .063, .841),
         (.291, .246, .821), left[4][-1]],
        [(.306, -.027, .696), (.337, .024, .690), (.345, .089, .679),
         (.266, .229, .646), left[5][-1]],
        [(.229, .055, .527), (.263, .093, .484), (.280, .136, .453),
         (.183, .225, .403), left[6][-1]],
    ]
    vertices, faces = [], []
    indices = {}
    part_edges = set()
    chestnut_faces = []
    for side, rows in ((-1, left), (1, right)):
        # A raised root on either bank leaves a shallow, off-centre part.
        root = []
        for i, (seam, outer) in enumerate(zip(part, rows[1])):
            point = Vector(seam).lerp(Vector(outer), .42)
            if i < len(part) - 1:
                point.z += .022
                if i == 0:
                    point.y -= .013
            root.append(tuple(point))
        rows = [part, root, *rows[1:]]
        grid = []
        for level, row in enumerate(rows):
            ring = []
            fluted = []
            for j, (start, end) in enumerate(zip(row, row[1:])):
                fluted.append(start)
                mid = (Vector(start) + Vector(end)) / 2
                normal = Vector((mid.x, mid.y, max(0, mid.z - .86))).normalized()
                if level:
                    # Broad, softly raised sections follow the hair down from the part.
                    mid += normal * (.024 if j == 0 else .016)
                    if level == len(rows) - 1:
                        mid.z -= .026
                fluted.append(tuple(mid))
            fluted.append(row[-1])
            for point in fluted:
                if point not in indices:
                    indices[point] = len(vertices)
                    vertices.append(point)
                ring.append(indices[point])
            if level == 0:
                part_edges.update(tuple(sorted(edge)) for edge in zip(ring, ring[1:]))
            if grid:
                for j in range(len(ring) - 1):
                    quad = (grid[-1][j], ring[j], ring[j + 1], grid[-1][j + 1])
                    if (side == -1 and j in (0, 1)) or (side == 1 and j == 1):
                        chestnut_faces.append(len(faces))
                    faces.append(quad if side > 0 else quad[::-1])
            grid.append(ring)
    mesh = bpy.data.meshes.new("Side part")
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    hair = bpy.data.objects.new("Swept hair", mesh)
    bpy.context.collection.objects.link(hair)
    _finish(hair, "HairLiv", True, None)
    mesh.materials.append(mat("ChestnutLiv"))
    for i in chestnut_faces:
        mesh.polygons[i].material_index = 1
    crease = mesh.attributes.new("crease_edge", "FLOAT", "EDGE")
    for edge in mesh.edges:
        if tuple(sorted(edge.vertices)) in part_edges:
            crease.data[edge.index].value = .8
    smooth = hair.modifiers.new("Combed curves", "SUBSURF")
    smooth.levels = 1
    thickness = hair.modifiers.new("Rounded ends", "SOLIDIFY")
    thickness.thickness = .035
    rim = hair.modifiers.new("Soft rim", "BEVEL")
    rim.width = .010
    rim.segments = 2


def _face_stroke(name, material, samples, inset=.002):
    # Follow the round cheek/forehead so both ends sit flush in three-quarter view.
    vertices, faces = [], []
    for i, (x, z, height) in enumerate(samples):
        y = -math.sqrt(.36 ** 2 - x ** 2 - (z - .86) ** 2)
        for j in range(8):
            a = j * math.tau / 8
            vertices.append((x, y - inset + .006 * math.cos(a), z + height * math.sin(a)))
        if i:
            for j in range(8):
                k = (j + 1) % 8
                faces.append(((i - 1)*8+j, (i - 1)*8+k, i*8+k, i*8+j))
    faces.extend([tuple(reversed(range(8))), tuple(range(len(vertices)-8, len(vertices)))])
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    _finish(obj, material, True, None)


def build():
    villager_base(hair=False, sprout=False)
    # outfit: sweater and a fine gold chain
    crew_neck("RibLight")
    necklace("Gold", pendant="Gold")
    _hair()
    sphere(.057, (.333, -.094, .795), "Skin", scale=(.57, .73, 1.18), seg=12, rings=8)
    for side in (-1, 1):
        brow = [(.057, .932, .005), (.073, .936, .012), (.111, .946, .013),
                (.151, .950, .011), (.179, .944, .008), (.200, .933, .002)]
        _face_stroke("Brow", "BrowLiv", sorted((side*x, z, h) for x, z, h in brow))
    _face_stroke("Smile", "SmileLiv", [
        (-.079, .734, .002), (-.058, .727, .006), (-.028, .721, .014),
        (0, .720, .015), (.032, .723, .013), (.061, .730, .006), (.079, .740, .002)])
    _face_stroke("Smile edge", "IvoryLiv", [
        (-.049, .730, .001), (-.023, .729, .004), (.007, .728, .004),
        (.031, .730, .003), (.049, .733, .001)], inset=.009)
    sphere(.008, (-.065, -.297, .668), "FreckleLiv", seg=8, rings=5)
