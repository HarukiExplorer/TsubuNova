// Wanga VFX GPU spawn shader. Mirrors wanga-sim-cpu/src/physics.rs exactly.

struct SpawnUniform {
    first_index: u32,
    count: u32,
    capacity: u32,
    _pad: u32,
    seeds: vec4<u32>,
    origin: vec4<f32>,
    shape: vec4<f32>,
    box_ext: vec4<f32>,
    life: vec4<f32>,
    size: vec4<f32>,
    vel: vec4<f32>,
    vel_dir: vec4<f32>,
    vel_extra: vec4<f32>,
    vel_extra2: vec4<f32>,
};

@group(0) @binding(0) var<uniform> u: SpawnUniform;
@group(0) @binding(1) var<storage, read_write> pos_age: array<vec4<f32>>;
@group(0) @binding(2) var<storage, read_write> vel_life: array<vec4<f32>>;
@group(0) @binding(3) var<storage, read_write> aux: array<vec4<f32>>;

const TAU: f32 = 6.283185307179586;

// High 32 bits of a 32x32->64 multiply, built from 16-bit partial products
// (WGSL has no 64-bit integers).
fn mul_hi(a: u32, b: u32) -> u32 {
    let a_lo = a & 0xFFFFu;
    let a_hi = a >> 16u;
    let b_lo = b & 0xFFFFu;
    let b_hi = b >> 16u;
    let p0 = a_lo * b_lo;
    let p1 = a_lo * b_hi;
    let p2 = a_hi * b_lo;
    let p3 = a_hi * b_hi;
    let mid = (p0 >> 16u) + (p1 & 0xFFFFu) + (p2 & 0xFFFFu);
    return p3 + (p1 >> 16u) + (p2 >> 16u) + (mid >> 16u);
}

fn philox(spawn_index: u32, channel: u32, effect_seed: u32, emitter_seed: u32) -> vec4<u32> {
    var c = array<u32, 4>(spawn_index, channel, emitter_seed, 0u);
    var k = array<u32, 4>(effect_seed ^ ((emitter_seed << 16u) | (emitter_seed >> 16u)), emitter_seed, 0x9E3779B9u, 0xBB67AE85u);
    for (var round = 0u; round < 10u; round = round + 1u) {
        let lo0 = 0xD2511F53u * c[0];
        let hi0 = mul_hi(0xD2511F53u, c[0]);
        let lo1 = 0xCD9E8D57u * c[2];
        let hi1 = mul_hi(0xCD9E8D57u, c[2]);
        c[0] = hi1 ^ c[1] ^ k[0];
        c[1] = lo1;
        c[2] = hi0 ^ c[3] ^ k[1];
        c[3] = lo0;
        if (round < 9u) {
            k[0] = k[0] + 0x9E3779B9u;
            k[1] = k[1] + 0xBB67AE85u;
        }
    }
    return vec4<u32>(c[0], c[1], c[2], c[3]);
}

fn unit(x: u32) -> f32 {
    return f32(x >> 8u) * (1.0 / 16777216.0);
}

fn rand4(spawn_index: u32, channel: u32, seeds: vec4<u32>) -> vec4<f32> {
    let c = philox(spawn_index, channel, seeds.x, seeds.y);
    return vec4<f32>(unit(c.x), unit(c.y), unit(c.z), unit(c.w));
}

fn unit_dir(r: vec3<f32>) -> vec3<f32> {
    let v = r * 2.0 - vec3<f32>(1.0);
    let l2 = dot(v, v);
    if (l2 < 1.0e-8) {
        return vec3<f32>(1.0, 0.0, 0.0);
    }
    return v / sqrt(l2);
}

fn shape_offset(u: SpawnUniform, r: vec4<f32>) -> vec3<f32> {
    let kind = u32(u.shape.x);
    if (kind == 1u) {
        return unit_dir(r.xyz) * (u.shape.y * r.w);
    }
    if (kind == 2u) {
        return unit_dir(r.xyz) * u.shape.y;
    }
    if (kind == 3u) {
        return (r.xyz * 2.0 - vec3<f32>(1.0)) * u.box_ext.xyz;
    }
    if (kind == 4u) {
        let a = r.x * TAU;
        let rr = u.shape.y + (r.y * 2.0 - 1.0) * u.shape.z;
        let c = cos(a) * rr;
        let s = sin(a) * rr;
        let axis = u32(u.shape.w);
        if (axis == 0u) {
            return vec3<f32>(0.0, c, s);
        }
        if (axis == 1u) {
            return vec3<f32>(c, 0.0, s);
        }
        return vec3<f32>(c, s, 0.0);
    }
    if (kind == 5u) {
        let rr = u.shape.y * sqrt(r.x);
        let a = r.y * TAU;
        let h = (r.z - 0.5) * u.box_ext.w;
        let c = cos(a) * rr;
        let s = sin(a) * rr;
        let axis = u32(u.shape.w);
        if (axis == 0u) {
            return vec3<f32>(h, c, s);
        }
        if (axis == 1u) {
            return vec3<f32>(c, h, s);
        }
        return vec3<f32>(c, s, h);
    }
    if (kind == 6u) {
        let h = r.z * u.box_ext.w;
        let rr = (u.shape.y + h * tan(clamp(u.shape.z, 0.0, 1.45))) * sqrt(r.x);
        let a = r.y * TAU;
        let c = cos(a) * rr;
        let s = sin(a) * rr;
        let axis = u32(u.shape.w);
        if (axis == 0u) {
            return vec3<f32>(h, c, s);
        }
        if (axis == 1u) {
            return vec3<f32>(c, h, s);
        }
        return vec3<f32>(c, s, h);
    }
    if (kind == 7u) {
        let a = r.x * TAU;
        let b = r.y * TAU;
        let tube_r = u.shape.z * sqrt(r.z);
        let rr = u.shape.y + cos(b) * tube_r;
        let c = cos(a) * rr;
        let s = sin(a) * rr;
        let w = sin(b) * tube_r;
        let axis = u32(u.shape.w);
        if (axis == 0u) {
            return vec3<f32>(w, c, s);
        }
        if (axis == 1u) {
            return vec3<f32>(c, w, s);
        }
        return vec3<f32>(c, s, w);
    }
    if (kind == 8u) {
        let t = r.x;
        let a = t * u.box_ext.z * TAU;
        let rr = u.shape.y + (r.y * 2.0 - 1.0) * u.shape.z;
        let h = (t - 0.5) * u.box_ext.w + (r.z * 2.0 - 1.0) * u.shape.z;
        let c = cos(a) * rr;
        let s = sin(a) * rr;
        let axis = u32(u.shape.w);
        if (axis == 0u) {
            return vec3<f32>(h, c, s);
        }
        if (axis == 1u) {
            return vec3<f32>(c, h, s);
        }
        return vec3<f32>(c, s, h);
    }
    return vec3<f32>(0.0);
}

fn spawn_velocity(u: SpawnUniform, local: vec3<f32>, r1: vec4<f32>, r0w: f32) -> vec3<f32> {
    let kind = u32(u.vel.x);
    let speed = mix(u.vel.y, u.vel.z, r1.w);
    let rnd = unit_dir(r1.xyz);
    if (kind == 0u) {
        let l2 = dot(local, local);
        var dir = rnd;
        if (l2 >= 1.0e-8) {
            dir = local / sqrt(l2);
        }
        return dir * speed;
    }
    if (kind == 1u) {
        var dir = u.vel_dir.xyz + rnd * u.vel.w;
        let dl2 = dot(dir, dir);
        if (dl2 > 1.0e-12) {
            dir = dir / sqrt(dl2);
        } else {
            dir = u.vel_dir.xyz;
        }
        return dir * speed + rnd * u.vel_dir.w;
    }
    if (kind == 2u) {
        let axis = u.vel_extra.xyz;
        let l2 = dot(local, local);
        let tr = cross(axis, local);
        let tl2 = dot(tr, tr);
        var tangent = rnd;
        if (tl2 >= 1.0e-8) {
            tangent = tr / sqrt(tl2);
        }
        var radial_dir = vec3<f32>(0.0);
        if (l2 >= 1.0e-8) {
            radial_dir = local / sqrt(l2);
        }
        let rs = mix(u.vel_extra.w, u.vel_extra2.x, r0w);
        return tangent * speed + radial_dir * rs;
    }
    return rnd * speed;
}

@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
    if (gid.x >= u.count) {
        return;
    }
    let idx = u.first_index + gid.x;
    let slot = idx % u.capacity;
    let r0 = rand4(idx, 0u, u.seeds);
    let r1 = rand4(idx, 1u, u.seeds);
    let r2 = rand4(idx, 2u, u.seeds);
    let local = shape_offset(u, r0);
    let pos = u.origin.xyz + local;
    let vel = spawn_velocity(u, local, r1, r0.w);
    let lifetime = mix(u.life.x, u.life.y, r2.x);
    let size = mix(u.size.x, u.size.y, r2.y);
    pos_age[slot] = vec4<f32>(pos, 0.0);
    vel_life[slot] = vec4<f32>(vel, lifetime);
    aux[slot] = vec4<f32>(size, r2.z, f32(idx), 0.0);
}
