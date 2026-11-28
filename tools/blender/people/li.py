"""Li's high hairline, swept-up crown, grey undercut and wide smile."""

from math import acos, cos, pi, sin, sqrt
from mathutils import Vector

PAL["HairLi"] = _lin("#262328")
PAL["TaperLi"] = _lin("#5a5559")
PAL["BrowLi"] = _lin("#292526")
PAL["LipLi"] = _lin("#47302e")

HEAD_Z = .86
HEAD_R = .36

CLIP_EDGE = (
    (0, 1.107), (38, 1.091), (56, 1.042), (68, .956),
    (76, .898), (83, .907), (90, .915), (100, .907),
    (116, .864), (144, .817), (180, .802),
)
TOP_EDGE = (
    (0, 1.091), (28, 1.084), (48, 1.064), (66, 1.036),
    (88, 1.012), (112, .994), (145, .976), (180, .969),
)


def edge_height(outline, degrees):
    for (a, za), (b, zb) in zip(outline, outline[1:]):
        if degrees <= b:
            t = (degrees - a) / (b - a)
            t = t * t * (3 - 2 * t)
            return za + (zb - za) * t
    return outline[-1][1]


def finish_mesh(name, material, vertices, faces):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    _finish(obj, material, True, name)


def hair_cap(name, material, outline, inner_r, outer_r, swept=False):
    # Front is -Y. Both walls follow the skull down to the same angular hem.
    segments, rows = 120, 40
    center = Vector((0, 0, HEAD_Z))
    sweep = Vector((.83, .58, .0))
    vertices, faces = [], []
    hem = [
        acos((edge_height(outline, min(i, segments - i) * 360 / segments)
              - HEAD_Z) / outer_r)
        for i in range(segments)
    ]

    def direction(row, col):
        az = 2 * pi * col / segments
        polar = hem[col % segments] * row / rows
        return Vector((sin(polar) * sin(az),
                       -sin(polar) * cos(az),
                       cos(polar)))

    def vertex(normal, radius):
        index = len(vertices)
        vertices.append(tuple(center + radius * normal))
        return index

    # Each patch replaces a region of the outer wall. Its entire perimeter
    # is shared with the surrounding hair. Columns wrap across the front.
    patches = []
    if swept:
        # The three front-crown points sit high enough to crest the outline.
        # The wider lateral and rear patches carry the sweep down the back.
        # Entries are first/last row, first/last column, lift and sweep.
        patches = [
            (3, 23, -20, -5, .072, .093),
            (3, 24, -5, 12, .098, .115),
            (4, 24, 12, 31, .080, .102),
            (6, 26, 31, 55, .064, .088),
            (4, 24, 55, 77, .068, .092),
            (5, 25, 77, 100, .063, .084),
            (26, 38, 24, 44, .047, .066),
            (27, 39, 45, 68, .056, .077),
            (26, 38, 70, 92, .050, .073),
            (26, 39, 93, 106, .044, .068),
            # Short upward flicks grow directly from the front hairline.
            (27, 40, -14, -5, .027, .038),
            (26, 40, -5, 5, .034, .046),
            (27, 40, 5, 16, .029, .041),
        ]

    covered = {
        (row, col % segments)
        for r0, r1, c0, c1, _, _ in patches
        for row in range(r0, r1)
        for col in range(c0, c1)
    }

    def wall(radius, inward):
        pole = vertex(Vector((0, 0, 1)), radius)
        indices = {}

        def at(row, col):
            key = (row, col % segments)
            if key not in indices:
                indices[key] = vertex(direction(*key), radius)
            return indices[key]

        for col in range(segments):
            face = (pole, at(1, col), at(1, col + 1))
            faces.append(face[::-1] if inward else face)

        for row in range(1, rows):
            for col in range(segments):
                if not inward and (row, col) in covered:
                    continue
                a, b = at(row, col), at(row + 1, col)
                c, d = at(row + 1, col + 1), at(row, col + 1)
                if inward:
                    faces.extend(((a, c, b), (a, d, c)))
                else:
                    faces.extend(((a, b, c), (a, c, d)))
        return at

    outer = wall(outer_r, False)
    inner = wall(inner_r, True)

    for r0, r1, c0, c1, lift, reach in patches:
        # Trace the footprint in the same winding as the removed faces.
        border = ([(r, c0) for r in range(r0, r1)]
                  + [(r1, c) for c in range(c0, c1)]
                  + [(r, c1) for r in range(r1, r0, -1)]
                  + [(r0, c) for c in range(c1, c0, -1)])
        previous = [outer(r, c) for r, c in border]
        roots = [direction(r, c) for r, c in border]
        axis = direction((r0 + r1) / 2, (c0 + c1) // 2)
        # On the forehead the upward component turns the little points back
        # into the hair. On the crown the tangent runs mostly right and back.
        flow = sweep + Vector((0, 0, .85 if r1 == rows else .42))
        tangent = (flow - axis * axis.dot(flow)).normalized()

        # Broad shoulders draw out into narrow, overhanging tips. Following
        # the sphere during interpolation keeps the roots rounded underneath.
        for t, height, travel in ((.32, .19, .10), (.66, .51, .38),
                                  (.86, .77, .69)):
            ring = []
            for root in roots:
                normal = root.lerp(axis, t).normalized()
                normal = (normal + tangent * (reach * travel / outer_r)).normalized()
                ring.append(vertex(normal, outer_r + lift * height))
            for i, a in enumerate(previous):
                j = (i + 1) % len(ring)
                faces.extend(((a, previous[j], ring[j]), (a, ring[j], ring[i])))
            previous = ring

        tip_normal = (axis + tangent * (reach / outer_r)).normalized()
        tip = vertex(tip_normal, outer_r + lift)
        for i, a in enumerate(previous):
            faces.append((a, previous[(i + 1) % len(previous)], tip))

    for i in range(segments):
        j = (i + 1) % segments
        faces.append((outer(rows, i), inner(rows, i),
                      inner(rows, j), outer(rows, j)))
    finish_mesh(name, material, vertices, faces)


def jaw_scale(local_z):
    t = abs((local_z + .16) / .14)
    if t >= 1:
        return 1.0
    return 1 + .12 * (1 - t * t) ** 2


def face_mark(name, x, z, width, height, material, rise=0):
    mark = sphere(1, (0, 0, 0), material, seg=32, rings=12, name=name)
    for vertex in mark.data.vertices:
        u, depth, v = vertex.co
        px = x + width * u
        pz = z + rise * u * u + height * v
        dz = pz - HEAD_Z
        original_x = px / jaw_scale(dz)
        surface = -sqrt(HEAD_R ** 2 - original_x ** 2 - dz ** 2)
        vertex.co = (px, surface - .003 + .006 * depth, pz)


def build():
    first = len(_built)
    villager_base(hair=False, sprout=False)
    # outfit: crewneck sweatshirt
    crew_neck()
    hem("RibLight")
    for obj in _built[first:]:
        if (obj.type == "MESH" and obj.dimensions.x > .6
                and any(slot.material and slot.material.name == "Skin"
                        for slot in obj.material_slots)):
            for vertex in obj.data.vertices:
                vertex.co.x *= jaw_scale(vertex.co.z)
            obj.data.update()

    hair_cap("Li clipped undercut", "TaperLi", CLIP_EDGE, .376, .382)
    hair_cap("Li swept crown", "HairLi", TOP_EDGE, .380, .398, swept=True)

    for side in (-1, 1):
        sphere(.052, (side * .351, -.014, .842), "Skin",
               scale=(.55, .73, 1), seg=12, rings=7)
        face_mark("Li straight brow", side * .139, .948, .073, .015, "BrowLi")
    sphere(.036, (0, -.349, .790), "Skin",
           scale=(1.06, .85, .88), seg=12, rings=8)
    face_mark("Li upturned smile", 0, .696, .086, .008, "LipLi", rise=.026)
