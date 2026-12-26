/* Wanga VFX runtime C ABI (revision 3).
 *
 * Link against wanga_ffi.dll / libwanga_ffi.so / libwanga_ffi.dylib (built from
 * crates/wanga-ffi) or compile the wasm module in crates/wanga-wasm for the web.
 *
 *   WangaRuntime* rt = wanga_runtime_create(json, json_len);
 *   wanga_runtime_set_tier(rt, 0);            // 0 ultra .. 3 fallback (optional)
 *   wanga_runtime_restart(rt);
 *   each frame: wanga_runtime_advance(rt, dt);
 *               wanga_runtime_copy_particles(rt, buf, cap);
 *               wanga_runtime_copy_emitters(rt, infos, cap);
 *               wanga_runtime_copy_trail_points(rt, trail, cap);
 *   wanga_runtime_destroy(rt);
 *
 * Coordinates are right-handed, Y-up, metres, seconds. Particle positions, velocities and
 * trail points are already transformed by the emitter hierarchy (parent, origin, rotation,
 * scale). Active parameters are `intensity` (float) and `tint` (colour) only.
 *
 * Rendering by renderer kind (see WangaEmitterInfo.renderer_kind):
 *   0 sprite: draw each particle as a billboard using WangaParticle.sprite / seed.
 *   1 ribbon, 2 beam: expand each strand of WangaTrailPoints into a camera-facing strip
 *     (side = normalize(cross(tangent, camera - point)); vertices = point +/- side * width),
 *     then shade with the reference ribbon/beam fragment shader.
 *   3 mesh: draw the mesh primitive (mesh_kind) once per particle using the emitter's
 *     world_matrix rotation/scale and particle size/colour.
 */
#ifndef WANGA_RUNTIME_H
#define WANGA_RUNTIME_H

#include <stddef.h>
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

#define WANGA_RUNTIME_ABI_VERSION 3u

typedef struct WangaRuntime WangaRuntime;

/* 64 bytes (16 x 4-byte fields). rgb is HDR (tint * emissive * intensity applied).
 * sprite: procedural shape code 0..12. seed: per-particle random value in [0, 1].
 * Positions and velocities are world-space after emitter transforms. */
typedef struct WangaParticle {
    float position[3];
    float size;
    float color[4];
    float velocity[3];
    float age_norm;
    float age;
    uint32_t emitter_index;
    uint32_t sprite;
    float seed;
} WangaParticle;

/* 272 bytes. Engine-facing metadata for one enabled emitter. */
typedef struct WangaEmitterInfo {
    uint32_t index;            /* matches WangaParticle.emitter_index */
    uint32_t renderer_kind;    /* 0 sprite, 1 ribbon, 2 beam, 3 mesh */
    uint32_t sprite;           /* sprite shape code 0..12 */
    uint32_t mesh_kind;        /* 0 orb, 1 crystal, 2 block, 3 ring, 4 tentacle, 5 monolith, 6 torus */
    uint32_t blend;            /* 0 additive, 1 alpha */
    uint32_t alignment;        /* 0 billboard, 1 velocity */
    uint32_t trail_segments;   /* centerline segment count (4..64) */
    uint32_t branch_depth;     /* beam recursion depth (0..4); strands = 1 + depth * 2 */
    int32_t parent_index;      /* enabled-emitter index, or -1 for none */
    uint32_t sim_space;        /* 0 world, 1 local */
    uint32_t capacity;         /* live capacity after tier clamping */
    float softness;
    float dispersion;
    float stretch;
    float size_scale;
    float emissive;
    float color[4];
    float world_matrix[16];    /* column-major parent_world * T(origin) * R * S */
    float render_matrix[16];   /* column-major effect-space -> world-space matrix */
    uint8_t id[64];            /* null-terminated UTF-8 identifier */
} WangaEmitterInfo;

/* 64 bytes. One ribbon/beam centerline sample, already in world space. Consecutive samples
 * with the same emitter_index and strand_id form one strand; s runs 0..1 along it.
 * colour is HDR rgb + alpha. mode: 0 ribbon, 1 beam. */
typedef struct WangaTrailPoint {
    float position[3];
    float color[4];
    float seed;
    float age_norm;
    float s;
    float width;
    float mode;
    uint32_t emitter_index;
    uint32_t strand_id;
    uint32_t strand;
    uint32_t branch_depth;
} WangaTrailPoint;

/* Playback states returned by wanga_runtime_state(). */
enum {
    WANGA_STATE_STOPPED = 0,
    WANGA_STATE_PLAYING = 1,
    WANGA_STATE_PAUSED = 2,
    WANGA_STATE_FINISHED = 3
};

/* Scalability tiers accepted by wanga_runtime_set_tier(). */
enum {
    WANGA_TIER_ULTRA = 0,
    WANGA_TIER_STANDARD = 1,
    WANGA_TIER_MOBILE = 2,
    WANGA_TIER_FALLBACK = 3
};

uint32_t wanga_runtime_abi_version(void);
const char* wanga_runtime_last_error(void);
const char* wanga_runtime_info(void);

WangaRuntime* wanga_runtime_create(const uint8_t* json, size_t json_len);
void wanga_runtime_destroy(WangaRuntime* rt);

void wanga_runtime_play(WangaRuntime* rt);
void wanga_runtime_pause(WangaRuntime* rt);
void wanga_runtime_toggle(WangaRuntime* rt);
void wanga_runtime_stop(WangaRuntime* rt);
void wanga_runtime_restart(WangaRuntime* rt);
void wanga_runtime_advance(WangaRuntime* rt, float dt);
void wanga_runtime_seek(WangaRuntime* rt, float time_sec);
void wanga_runtime_prewarm(WangaRuntime* rt, uint32_t steps);
void wanga_runtime_set_loop(WangaRuntime* rt, uint8_t looping);

uint32_t wanga_runtime_state(WangaRuntime* rt);
float wanga_runtime_time(WangaRuntime* rt);
float wanga_runtime_duration(WangaRuntime* rt);
uint32_t wanga_runtime_fps(WangaRuntime* rt);

uint32_t wanga_runtime_particle_count(WangaRuntime* rt);
uint32_t wanga_runtime_copy_particles(WangaRuntime* rt, WangaParticle* out, uint32_t max_particles);
uint32_t wanga_runtime_emitter_count(WangaRuntime* rt);
uint32_t wanga_runtime_copy_emitters(WangaRuntime* rt, WangaEmitterInfo* out, uint32_t max_emitters);
uint32_t wanga_runtime_trail_point_count(WangaRuntime* rt);
uint32_t wanga_runtime_copy_trail_points(WangaRuntime* rt, WangaTrailPoint* out, uint32_t max_points);

/* Active parameters only: intensity (float, default 1, 0..4) and tint (colour). */
uint8_t wanga_runtime_set_f32(WangaRuntime* rt, const char* name, float value);
uint8_t wanga_runtime_set_color(WangaRuntime* rt, const char* name, float r, float g, float b, float a);
uint8_t wanga_runtime_get_f32(WangaRuntime* rt, const char* name, float* out_value);

/* Scalability tier. Rebuilds the simulation with the selected tier budget at t = 0. */
uint8_t wanga_runtime_set_tier(WangaRuntime* rt, uint32_t tier);
uint32_t wanga_runtime_tier(WangaRuntime* rt);

/* Queued events are capped at 256 per instance; the oldest event is dropped when full. */
uint32_t wanga_runtime_event_count(WangaRuntime* rt);
/* Events: "started", "looped", "finished", "audio_cue" (payload = cue id). */
uint8_t wanga_runtime_pop_event(WangaRuntime* rt, float* out_time, uint8_t* name_buf, size_t name_cap, uint8_t* payload_buf, size_t payload_cap);

#ifdef __cplusplus
}
#endif

#endif /* WANGA_RUNTIME_H */
