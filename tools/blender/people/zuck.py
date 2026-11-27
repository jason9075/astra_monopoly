"""Mark Zuckerberg with a close curly crop and his heather-grey crew-neck tee."""

from math import acos, cos, exp, pi, sin, sqrt, tau
from random import Random

PAL["HairZuck"] = _lin("#654432")
PAL["BrowZuck"] = _lin("#805c49")
PAL["SkinZuck"] = _lin("#f4d3bd")
PAL["CheekZuck"] = _lin("#eabfac")
PAL["SmileZuck"] = _lin("#9c675a")
PAL["TeeZuck"] = _lin("#898b8e")
PAL["RibZuck"] = _lin("#777a7d")
PAL["DenimZuck"] = _lin("#424b57")
PAL["ShoeZuck"] = _lin("#515358")


def _surface(name, points, faces, material):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(points, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    return _finish(obj, material, True, name)


def _hairline(a):
    # A high forehead, a small point ahead of each ear, then a low nape.
    edge = .902 + .139*cos(a) + .019*cos(2*a)
    edge += .033*exp(-((abs(a)-.72)/.23)**2) - .049*exp(-((abs(a)-1.32)/.14)**2)
    edge += .009*sin(17*a + .7*sin(5*a)) + .004*cos(9*a)
    return acos((edge-.86)/.37)


def _crop():
    # Shallow bent ridges share one scalp surface so curls nest against each other.
    rng = Random(27)
    curls = []
    for row, count in enumerate((1, 6, 12, 17, 21, 23)):
        for i in range(count):
            a = (i + .47*(row % 2) + rng.uniform(-.16, .16))*tau/count
            a = (a + pi) % tau - pi
            p = _hairline(a)*max(0, row + rng.uniform(-.12, .12))/5.15
            curls.append((sin(p)*sin(a), -sin(p)*cos(a), cos(p), a, p,
                          rng.uniform(-1.1, 1.1), rng.uniform(.021, .033)))

    def relief(x, y, z):
        height = 0
        for cx, cy, cz, a, p, tilt, depth in curls:
            dx, dy, dz = x-cx, y-cy, z-cz
            if dx*dx + dy*dy + dz*dz > .16:
                continue
            u = dx*cos(a) + dy*sin(a)
            v = (dx*sin(a) - dy*cos(a))*cos(p) - dz*sin(p)
            along = u*cos(tilt) + v*sin(tilt)
            across = v*cos(tilt) - u*sin(tilt)
            bend = across - 3.7*along*along + .035
            height += depth*exp(-(along/.164)**2 - (bend/.083)**2)
        return height

    points = [(0, 0, .86 + .367 + relief(0, 0, 1))]
    faces = []
    segments, rows = 96, 20
    for row in range(1, rows+2):
        for i in range(segments):
            a = i*tau/segments - pi
            p = _hairline(a)*min(1, row/rows)
            x, y, z = sin(p)*sin(a), -sin(p)*cos(a), cos(p)
            radius = .367 + relief(x, y, z) if row <= rows else .349
            points.append((radius*x, radius*y, .86 + radius*z))
            j = 1 + (row-1)*segments + i
            k = 1 + (row-1)*segments + (i+1) % segments
            faces.append((0, j, k) if row == 1 else (j-segments, j, k, k-segments))
    _surface("Short curls", points, faces, "HairZuck")


def _face_line(name, profile, material):
    points, faces = [], []
    for x, z, half_width in sorted(profile):
        for h in (z+half_width, z-half_width):
            points.append((x, -sqrt(.36**2-x*x-(h-.86)**2)-.002, h))
        n = len(points)
        if n >= 4:
            faces.append((n-4, n-3, n-1, n-2))
    _surface(name, points, faces, material)


def _heather():
    # Short, low-contrast yarn flecks tile across the base pawn's existing UVs.
    size = 128
    rng = Random(84)
    yarn = [rng.uniform(-.014, .014) for _ in range(size*size)]
    for _ in range(2400):
        x, y = rng.randrange(size), rng.randrange(size)
        length = rng.randrange(2, 8)
        value = rng.uniform(-.09, .09)
        for j in range(length):
            yarn[y*size + (x+j) % size] += value*sin(pi*(j+.5)/length)
    pixels = []
    for fleck in yarn:
        pixels.extend(1.055*(c*(1+fleck))**(1/2.4)-.055 for c in PAL["TeeZuck"])
        pixels.append(1)
    tile = bpy.data.images.new("Heather grey yarn", width=size, height=size)
    tile.colorspace_settings.name = "sRGB"
    tile.pixels.foreach_set(pixels)
    tile.pack()
    tree = mat("TeeZuck").node_tree
    texture = tree.nodes.new("ShaderNodeTexImage")
    texture.image = tile
    shader = next(n for n in tree.nodes if n.type == "BSDF_PRINCIPLED")
    tree.links.new(texture.outputs["Color"], shader.inputs["Base Color"])


def build():
    villager_base(hair=False, sprout=False)
    for obj in _built:
        material = obj.data.materials[0].name
        if material == "Body":
            arm = obj.name.startswith(("ArmL", "ArmR"))
            obj.data.materials[0] = mat("TeeZuck")
            obj.data.materials.append(mat("SkinZuck" if arm else "DenimZuck"))
            for face in obj.data.polygons:
                face.material_index = int(face.center.z < (-.012 if arm else -.107))
        elif material == "Skin":
            obj.data.materials[0] = mat("SkinZuck")
        elif material == "Cheek":
            obj.data.materials[0] = mat("CheekZuck")
            obj.scale.y *= .45
            obj.scale.z *= .66
            obj.rotation_euler.z = .55 if obj.location.x > 0 else -.55
            obj.rotation_euler.x = .32
            obj.location.y = -.284
        elif material == "Shoe":
            obj.data.materials[0] = mat("ShoeZuck")

    _heather()
    # Follow the ellipsoid at a lower latitude in front to scoop the neckline.
    collar = torus(.154, .009, (0, 0, .32), "RibZuck", seg=(32, 6))
    for v in collar.data.vertices:
        x, y, z = v.co
        r = sqrt(x*x + y*y)
        neck = .154 - .044*y/r
        v.co = (x*(neck+r-.154)/r, .9*y*(neck+r-.154)/r,
                .2625*sqrt(1-(neck/.25)**2) + z)
    _crop()
    for side in (-1, 1):
        sphere(.062, (side*.348, -.006, .839), "SkinZuck",
               scale=(.62, .67, 1), seg=12, rings=7)
        sphere(.009, (side*.12-.009, -.365, .854), "Dot", scale=(1, .5, 1), seg=8, rings=4)
        brow = [(.054, .929, .003), (.083, .939, .009), (.127, .945, .010),
                (.160, .943, .007), (.190, .934, .002)]
        _face_line("Brow", [(side*x, z, w) for x, z, w in brow], "BrowZuck")
    sphere(.037, (0, -.350, .802), "SkinZuck", scale=(.87, 1.08, 1.05), seg=12, rings=8)
    _face_line("Smile", [(-.087, .720, .002), (-.062, .711, .005),
                         (-.023, .705, .006), (.018, .706, .006),
                         (.063, .716, .005), (.088, .730, .002)], "SmileZuck")
