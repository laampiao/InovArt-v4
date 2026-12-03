import { mkdir, writeFile } from "node:fs/promises";
import { deflateSync } from "node:zlib";

const output = new URL("../public/models/arte/", import.meta.url);
const tau = 2 * Math.PI;

const surfaces = {
  clay: { name: "Terracota", color: [0.46, 0.17, 0.073], roughness: 0.82 },
  teal: { name: "Esmalte verde", color: [0.055, 0.22, 0.185], roughness: 0.46 },
  slip: { name: "Engobe claro", color: [0.79, 0.56, 0.31], roughness: 0.64 },
  blue: { name: "Madeira pintada", color: [0.035, 0.10, 0.47], roughness: 0.54 },
  brass: { name: "Latão", color: [0.61, 0.38, 0.14], metallic: 0.68, roughness: 0.36 },
  bristle: { name: "Cerdas", color: [0.35, 0.19, 0.096], roughness: 0.96 },
  wood: { name: "Madeira", color: [0.35, 0.115, 0.056], roughness: 0.7 },
  steel: { name: "Aço", color: [0.29, 0.31, 0.31], metallic: 0.68, roughness: 0.37 },
  rubber: { name: "Borracha de gravura", color: [0.055, 0.069, 0.087], roughness: 0.94 },
};

function makeMesh() {
  return { positions: [], normals: [], groups: new Map() };
}

function revolve(mesh, profile, options = {}) {
  const { sides = 48, transform = ([x, y, z]) => [x, y, z], ripple = 0 } = options;
  const offset = mesh.positions.length / 3;
  for (const [row, [radius, height]] of profile.entries()) {
    const previous = profile[Math.max(0, row - 1)];
    const next = profile[Math.min(profile.length - 1, row + 1)];
    const dr = next[0] - previous[0];
    const dy = next[1] - previous[1];
    const length = Math.hypot(dr, dy) || 1;
    for (let side = 0; side < sides; side++) {
      const angle = tau * side / sides;
      const adjustedRadius = radius * (1 + ripple * Math.cos(12 * angle));
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      mesh.positions.push(...transform([adjustedRadius * cos, height, adjustedRadius * sin], true));
      mesh.normals.push(...transform([dy * cos / length, -dr / length, dy * sin / length], false));
    }
  }
  for (let row = 0; row < profile.length - 1; row++) {
    const surface = profile[row][2];
    const indices = mesh.groups.get(surface) ?? [];
    for (let side = 0; side < sides; side++) {
      const first = offset + row * sides;
      const a = first + side;
      const b = first + (side + 1) % sides;
      const c = a + sides;
      const d = b + sides;
      if (profile[row][0] > 0) indices.push(a, c, b);
      if (profile[row + 1][0] > 0) indices.push(b, c, d);
    }
    mesh.groups.set(surface, indices);
  }
}

function cylinder(mesh, radius, start, finish, surface) {
  const dx = finish[0] - start[0];
  const dy = finish[1] - start[1];
  const length = Math.hypot(dx, dy);
  const transform = ([x, y, z], position) => [
    (dy * x + dx * y) / length + (position ? start[0] : 0),
    (-dx * x + dy * y) / length + (position ? start[1] : 0),
    z + (position ? start[2] : 0),
  ];
  revolve(mesh, [[0, 0, surface], [radius, 0, surface], [radius, length, surface], [0, length]], { transform, sides: 24 });
}

const vessel = makeMesh();
revolve(vessel, [
  [0, -1.12, "clay"], [0.43, -1.12, "clay"], [0.49, -1.07, "clay"], [0.47, -0.98, "clay"],
  [0.56, -0.93, "clay"], [0.68, -0.81, "clay"], [0.76, -0.65, "clay"], [0.81, -0.49, "clay"],
  [0.83, -0.36, "slip"], [0.831, -0.326, "teal"], [0.84, -0.29, "teal"],
  [0.82, -0.16, "teal"], [0.78, -0.02, "teal"], [0.75, 0.08, "teal"],
  [0.716, 0.156, "slip"], [0.699, 0.19, "clay"], [0.67, 0.246, "clay"],
  [0.57, 0.39, "clay"], [0.44, 0.54, "clay"], [0.33, 0.66, "clay"], [0.295, 0.77, "clay"],
  [0.29, 0.89, "clay"], [0.32, 0.96, "teal"], [0.365, 1.015, "teal"], [0.36, 1.06, "slip"],
  [0.273, 1.06, "teal"], [0.24, 1.007, "teal"], [0.224, 0.9, "clay"], [0.22, 0.79, "clay"],
  [0.26, 0.67, "clay"], [0.36, 0.52, "clay"], [0.49, 0.37, "clay"], [0.62, 0.18, "clay"],
  [0.738, -0.16, "clay"], [0.762, -0.36, "clay"], [0.71, -0.59, "clay"],
  [0.62, -0.77, "clay"], [0.47, -0.93, "clay"], [0, -0.99],
], { sides: 72, ripple: 0.026 });

const paintbrush = makeMesh();
revolve(paintbrush, [
  [0, -1.21, "blue"], [0.029, -1.2, "blue"], [0.064, -1.08, "blue"], [0.102, -0.7, "blue"],
  [0.122, -0.27, "blue"], [0.112, 0.13, "blue"], [0.097, 0.32, "brass"],
  [0.108, 0.35, "brass"], [0.106, 0.39, "brass"], [0.123, 0.63, "brass"], [0.127, 0.67, "bristle"],
  [0.13, 0.735, "bristle"], [0.126, 0.83, "bristle"], [0.105, 1.01, "bristle"],
  [0.056, 1.15, "bristle"], [0, 1.22],
], { ripple: 0.065 });

const printRoller = makeMesh();
revolve(printRoller, [
  [0, -1.02, "wood"], [0.123, -1.02, "wood"], [0.164, -0.98, "wood"], [0.169, -0.84, "wood"],
  [0.153, -0.69, "wood"], [0.126, -0.5, "wood"], [0.143, -0.29, "steel"],
  [0.148, -0.2, "steel"], [0.119, -0.16, "steel"], [0, -0.16],
]);
cylinder(printRoller, 0.049, [0, -0.17, 0], [0, 0.12, 0], "steel");
cylinder(printRoller, 0.038, [-0.77, 0.12, 0], [0.77, 0.12, 0], "steel");
cylinder(printRoller, 0.038, [-0.77, 0.12, 0], [-0.77, 0.6, 0], "steel");
cylinder(printRoller, 0.038, [0.77, 0.12, 0], [0.77, 0.6, 0], "steel");
cylinder(printRoller, 0.067, [-0.79, 0.6, 0], [0.79, 0.6, 0], "steel");
cylinder(printRoller, 0.202, [-0.64, 0.6, 0], [0.64, 0.6, 0], "rubber");
cylinder(printRoller, 0.155, [-0.667, 0.6, 0], [-0.64, 0.6, 0], "brass");
cylinder(printRoller, 0.155, [0.64, 0.6, 0], [0.667, 0.6, 0], "brass");

function createGltf(mesh, filename, title) {
  const parts = [];
  const bufferViews = [];
  const accessors = [];
  let offset = 0;
  const addAccessor = (values, type, componentType, target, bounds = {}) => {
    const buffer = Buffer.from(values.buffer);
    parts.push(buffer);
    bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: buffer.length, target });
    const padding = (4 - buffer.length % 4) % 4;
    if (padding) parts.push(Buffer.alloc(padding));
    offset += buffer.length + padding;
    accessors.push({ bufferView: bufferViews.length - 1, componentType, count: values.length / (type === "VEC3" ? 3 : 1), type, ...bounds });
    return accessors.length - 1;
  };
  const bounds = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
  const positions = Float32Array.from(mesh.positions);
  for (const [index, value] of positions.entries()) {
    const axis = index % 3;
    bounds.min[axis] = Math.min(bounds.min[axis], value);
    bounds.max[axis] = Math.max(bounds.max[axis], value);
  }
  const attributes = {
    POSITION: addAccessor(positions, "VEC3", 5126, 34962, bounds),
    NORMAL: addAccessor(Float32Array.from(mesh.normals), "VEC3", 5126, 34962),
  };
  const materials = [];
  const primitives = [];
  for (const [surface, indices] of mesh.groups) {
    const { name, color, metallic = 0, roughness } = surfaces[surface];
    materials.push({ name, pbrMetallicRoughness: { baseColorFactor: [...color, 1], metallicFactor: metallic, roughnessFactor: roughness } });
    primitives.push({ attributes, indices: addAccessor(Uint16Array.from(indices), "SCALAR", 5123, 34963), material: materials.length - 1 });
  }
  const buffer = Buffer.concat(parts);
  return [{
    asset: { version: "2.0", generator: "InovArt procedural studies" },
    scene: 0, scenes: [{ nodes: [0] }], nodes: [{ name: title, mesh: 0 }],
    meshes: [{ primitives }], materials, bufferViews, accessors,
    buffers: [{ uri: filename + ".bin", byteLength: buffer.length }],
  }, buffer];
}

function chunk(name, data) {
  const bytes = Buffer.concat([Buffer.from(name), data]);
  let crc = -1;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  const size = Buffer.alloc(4);
  const checksum = Buffer.alloc(4);
  size.writeUInt32BE(data.length);
  checksum.writeUInt32BE((crc ^ -1) >>> 0);
  return Buffer.concat([size, bytes, checksum]);
}

function renderPoster(mesh) {
  const size = 640;
  const scale = 224;
  const angle = Math.PI * 0.106;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const rows = Buffer.alloc(size * (1 + size * 4));
  const depths = new Float32Array(size * size).fill(-Infinity);
  const projected = [];
  for (let i = 0; i < mesh.positions.length; i += 3) {
    const [x, y, z] = mesh.positions.slice(i, i + 3);
    const [nx, ny, nz] = mesh.normals.slice(i, i + 3);
    const light = Math.max(0, nx * -0.38 + ny * 0.48 + nz * 0.79);
    projected.push([size / 2 + x * scale, size / 2 - (y * cos - z * sin) * scale, y * sin + z * cos, light]);
  }
  for (const [surface, indices] of mesh.groups) {
    const { color } = surfaces[surface];
    for (let i = 0; i < indices.length; i += 3) {
      const [a, b, c] = indices.slice(i, i + 3).map(index => projected[index]);
      const denominator = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1]);
      if (Math.abs(denominator) < 1e-6) continue;
      for (let y = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1]))); y <= Math.min(size - 1, Math.ceil(Math.max(a[1], b[1], c[1]))); y++) {
        for (let x = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0]))); x <= Math.min(size - 1, Math.ceil(Math.max(a[0], b[0], c[0]))); x++) {
          const dx = x + 0.5 - c[0];
          const dy = y + 0.5 - c[1];
          const u = ((b[1] - c[1]) * dx + (c[0] - b[0]) * dy) / denominator;
          const v = ((c[1] - a[1]) * dx + (a[0] - c[0]) * dy) / denominator;
          const w = 1 - u - v;
          if (u < 0 || v < 0 || w < 0) continue;
          const depth = a[2] * u + b[2] * v + c[2] * w;
          if (depth <= depths[y * size + x]) continue;
          depths[y * size + x] = depth;
          const light = 0.33 + 0.72 * (a[3] * u + b[3] * v + c[3] * w);
          const noise = 0.98 + ((x * 37 ^ y * 97) & 15) / 420;
          const pixel = y * (1 + size * 4) + 1 + x * 4;
          for (const [channel, pigment] of color.entries()) {
            rows[pixel + channel] = Math.round(255 * Math.min(1, (pigment * light * noise) ** (1 / 2.2)));
          }
          rows[pixel + 3] = 255;
        }
      }
    }
  }

  const header = Buffer.alloc(13);
  header.writeUInt32BE(size);
  header.writeUInt32BE(size, 4);
  header[8] = 8;
  header[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", header), chunk("IDAT", deflateSync(rows)), chunk("IEND", Buffer.alloc(0)),
  ]);
}

await mkdir(output, { recursive: true });
for (const [filename, title, mesh] of [
  ["vaso", "Vaso de cerâmica", vessel],
  ["pincel", "Pincel", paintbrush],
  ["rolo-de-gravura", "Rolo de gravura", printRoller],
]) {
  const [model, buffer] = createGltf(mesh, filename, title);
  await writeFile(new URL(filename + ".gltf", output), JSON.stringify(model) + "\n");
  await writeFile(new URL(filename + ".bin", output), buffer);
}
await writeFile(new URL("vaso.png", output), renderPoster(vessel));
