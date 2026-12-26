// Marks every particle slot dead.

struct ClearUniform {
    capacity: u32,
    _pad0: u32,
    _pad1: u32,
    _pad2: u32,
};

@group(0) @binding(0) var<uniform> u: ClearUniform;
@group(0) @binding(1) var<storage, read_write> pos_age: array<vec4<f32>>;

@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
    if (gid.x >= u.capacity) {
        return;
    }
    pos_age[gid.x] = vec4<f32>(0.0, 0.0, 0.0, -1.0);
}
