// Wanga VFX GPU update shader. Mirrors wanga-sim-cpu/src/physics.rs `step_particle`
// and wanga-core/src/noise.rs `curl_noise`.

struct SimUniform {
    dt: f32,
    time: f32,
    capacity: f32,
    force_count: f32,
    origin: vec4<f32>,
    seeds: vec4<u32>,
    forces: array<vec4<f32>, 24>,
};

@group(0) @binding(0) var<uniform> u: SimUniform;
@group(0) @binding(1) var<storage, read_write> pos_age: array<vec4<f32>>;
@group(0) @binding(2) var<storage, read_write> vel_life: array<vec4<f32>>;
@group(0) @binding(3) var<storage, read_write> aux: array<vec4<f32>>;

fn hash3(x: i32, y: i32, z: i32) -> f32 {
    var h = (bitcast<u32>(x) * 0x8da6b343u) ^ (bitcast<u32>(y) * 0xd8163841u) ^ (bitcast<u32>(z) * 0xcb1ab31fu);
    h = h ^ (h >> 13u);
    h = h * 0x5bd1e995u;
    h = h ^ (h >> 15u);
    return f32(h >> 8u) * (1.0 / 16777216.0);
}

fn smooth01(t: f32) -> f32 {
    return t * t * (3.0 - 2.0 * t);
}

fn value_noise3(p: vec3<f32>) -> f32 {
    let ip = floor(p);
    let f = p - ip;
    let ix = i32(ip.x);
    let iy = i32(ip.y);
    let iz = i32(ip.z);
    let u = smooth01(f.x);
    let v = smooth01(f.y);
    let w = smooth01(f.z);
    let c000 = hash3(ix, iy, iz);
    let c100 = hash3(ix + 1, iy, iz);
    let c010 = hash3(ix, iy + 1, iz);
    let c110 = hash3(ix + 1, iy + 1, iz);
    let c001 = hash3(ix, iy, iz + 1);
    let c101 = hash3(ix + 1, iy, iz + 1);
    let c011 = hash3(ix, iy + 1, iz + 1);
    let c111 = hash3(ix + 1, iy + 1, iz + 1);
    let x00 = c000 + (c100 - c000) * u;
    let x10 = c010 + (c110 - c010) * u;
    let x01 = c001 + (c101 - c001) * u;
    let x11 = c011 + (c111 - c011) * u;
    let y0 = x00 + (x10 - x00) * v;
    let y1 = x01 + (x11 - x01) * v;
    return y0 + (y1 - y0) * w;
}

fn potential(p: vec3<f32>, comp: i32) -> f32 {
    var off = vec3<f32>(0.0);
    if (comp == 1) {
        off = vec3<f32>(31.4, 47.2, 12.3);
    } else if (comp == 2) {
        off = vec3<f32>(17.1, 23.7, 53.9);
    }
    return value_noise3(p + off) * 2.0 - 1.0;
}

fn curl_noise(p: vec3<f32>) -> vec3<f32> {
    let e = 0.05;
    let inv_e = 20.0;
    let px = potential(p, 0);
    let py = potential(p, 1);
    let pz = potential(p, 2);
    let px_dz = potential(p + vec3<f32>(0.0, 0.0, e), 0);
    let px_dy = potential(p + vec3<f32>(0.0, e, 0.0), 0);
    let py_dz = potential(p + vec3<f32>(0.0, 0.0, e), 1);
    let py_dx = potential(p + vec3<f32>(e, 0.0, 0.0), 1);
    let pz_dx = potential(p + vec3<f32>(e, 0.0, 0.0), 2);
    let pz_dy = potential(p + vec3<f32>(0.0, e, 0.0), 2);
    return vec3<f32>(
        (pz_dy - pz) * inv_e - (py_dz - py) * inv_e,
        (px_dz - px) * inv_e - (pz_dx - pz) * inv_e,
        (py_dx - py) * inv_e - (px_dy - px) * inv_e,
    );
}

@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
    if (gid.x >= u32(u.capacity)) {
        return;
    }
    let slot = gid.x;
    var pa = pos_age[slot];
    let vl = vel_life[slot];
    if (pa.w < 0.0 || pa.w >= vl.w) {
        pos_age[slot] = vec4<f32>(pa.xyz, -1.0);
        return;
    }
    var age = pa.w + u.dt;
    if (age >= vl.w) {
        pos_age[slot] = vec4<f32>(pa.xyz, -1.0);
        return;
    }
    var pos = pa.xyz;
    var vel = vl.xyz;
    let dt = u.dt;
    let count = u32(u.force_count);
    for (var i = 0u; i < count; i = i + 1u) {
        let b = i * 3u;
        let s0 = u.forces[b];
        let s1 = u.forces[b + 1u];
        let s2 = u.forces[b + 2u];
        let kind = u32(s0.x);
        if (kind == 0u) {
            vel = vel + s0.yzw * dt;
        } else if (kind == 1u) {
            vel = vel * s0.y;
        } else if (kind == 2u) {
            let axis = s0.yzw;
            let strength = s1.x;
            let radius = s1.y;
            let center = vec3<f32>(s1.z, s1.w, s2.x);
            let rel = pos - center;
            let r2 = dot(rel, rel);
            let rr = radius * radius;
            let falloff = 1.0 / (1.0 + r2 / rr);
            vel = vel + cross(axis, rel) * (strength * falloff / radius) * dt;
        } else if (kind == 3u) {
            let center = s0.yzw;
            let radius = s1.x;
            let strength = s1.y;
            let rel = center - pos;
            let r2 = dot(rel, rel);
            let r = sqrt(r2);
            let falloff = 1.0 / (1.0 + r2 / (radius * radius));
            var dir = vec3<f32>(0.0);
            if (r > 1.0e-4) {
                dir = rel / r;
            }
            vel = vel + dir * (strength * falloff) * dt;
        } else if (kind == 4u) {
            let sp = pos * s0.z + vec3<f32>(13.1, 7.7, u.time * s0.w);
            vel = vel + curl_noise(sp) * (s0.y * dt);
        } else if (kind == 5u) {
            let py = s0.y;
            let bounce = s0.z;
            let fric = 1.0 - s0.w;
            if (pos.y + vel.y * dt < py && vel.y < 0.0) {
                vel.y = -vel.y * bounce;
                vel.x = vel.x * fric;
                vel.z = vel.z * fric;
            }
        } else if (kind == 6u) {
            let center = s0.yzw;
            let radius = s1.x;
            let bounce = s1.y;
            let fric = 1.0 - s1.z;
            let next_rel = (pos + vel * dt) - center;
            let dist = length(next_rel);
            if (dist < radius && dist > 1.0e-4) {
                let n = next_rel / dist;
                let vn = dot(vel, n);
                if (vn < 0.0) {
                    let vt = vel - n * vn;
                    vel = vt * fric - n * (vn * bounce);
                }
            }
        } else if (kind == 7u) {
            let axis = s0.yzw;
            let spin = s1.x;
            let pull = s1.y;
            let lift = s1.z;
            let radius = s1.w;
            let center = s2.xyz;
            let rel = pos - center;
            let axial = dot(rel, axis);
            let radial_v = rel - axis * axial;
            let r = length(radial_v);
            var r_dir = vec3<f32>(1.0, 0.0, 0.0);
            if (r > 1.0e-4) {
                r_dir = radial_v / r;
            }
            let tang = cross(axis, r_dir);
            let falloff = 1.0 / (1.0 + (r * r) / max(radius * radius, 0.01));
            let ring_pull = (radius - r) * pull;
            vel = vel + (tang * (spin * falloff) + r_dir * ring_pull + axis * (lift * falloff - axial * pull * 0.35)) * dt;
        }
    }
    pos = pos + vel * dt;
    pos_age[slot] = vec4<f32>(pos, age);
    vel_life[slot] = vec4<f32>(vel, vl.w);
}
