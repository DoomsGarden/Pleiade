#pragma once
#include "scene.hpp"

namespace pl {
struct ActorPalette {
    V3 jacket, trousers, skin, leather, accent;
};

inline constexpr ActorPalette fieldActor{
    {.13f, .29f, .24f}, {.095f, .115f, .14f}, {.56f, .31f, .20f}, {.15f, .092f, .060f}, {.57f, .30f, .12f}};
inline constexpr ActorPalette scoutActor{
    {.075f, .21f, .36f}, {.085f, .115f, .155f}, {.56f, .31f, .20f}, {.15f, .092f, .060f}, {.10f, .53f, .76f}};
inline constexpr float actorCanvasRoughness = .91f, actorLeatherRoughness = .52f, actorSkinRoughness = .66f;
inline constexpr V3 actorCapColor{.058f, .075f, .086f};

// A 120-triangle rounded part shared by limbs, clothing and the face.
inline void buildActorPartMesh(std::vector<Vertex> &vertices, std::vector<uint32_t> &indices) {
    constexpr int sides = 10;
    constexpr std::array<float, 6> heights{-.5f, -.455f, -.33f, .29f, .445f, .5f};
    constexpr std::array<float, 6> radii{.27f, .415f, .49f, .5f, .42f, .28f};
    for (size_t ring = 0; ring < heights.size(); ++ring) {
        const size_t lower = ring == 0 ? 0 : ring - 1;
        const size_t upper = std::min(ring + 1, heights.size() - 1);
        const float slope = (radii[upper] - radii[lower]) / (heights[upper] - heights[lower]);
        for (int i = 0; i <= sides; ++i) {
            const float angle = 2 * pi * (i % sides) / sides;
            const float x = std::cos(angle), z = std::sin(angle);
            vertices.push_back({{x * radii[ring], heights[ring], z * radii[ring]},
                                unit({x, -slope, z}), float(i) / sides, heights[ring] + .5f});
        }
    }
    for (size_t ring = 0; ring + 1 < heights.size(); ++ring)
        for (int i = 0; i < sides; ++i) {
            const uint32_t a = uint32_t(ring * (sides + 1) + i), b = a + sides + 1;
            indices.insert(indices.end(), {a, b, a + 1, b, b + 1, a + 1});
        }
    for (int cap : {0, 1}) {
        const size_t ring = cap ? heights.size() - 1 : 0;
        const V3 normal{0, cap ? 1.f : -1.f, 0};
        const uint32_t center = uint32_t(vertices.size());
        vertices.push_back({{0, heights[ring], 0}, normal});
        for (int i = 0; i <= sides; ++i)
            vertices.push_back({vertices[ring * (sides + 1) + i].p, normal});
        for (int i = 1; i <= sides; ++i)
            indices.insert(indices.end(), {center, center + uint32_t(i + cap), center + uint32_t(i + 1 - cap)});
    }
}

inline void appendActor(Scene &scene, V3 feet, V3 heading, const ActorPalette &palette,
                        float walkPhase = 0, bool walking = false) {
    V3 forward = unit({heading.x, 0, heading.z});
    if (length(forward) == 0)
        forward = {0, 0, 1};
    M4 root = transform(feet, {1, 1, 1});
    root.at(0, 0) = root.at(2, 2) = forward.z;
    root.at(0, 2) = forward.x;
    root.at(2, 0) = -forward.x;
    const auto offset = [](V3 p) { return transform(p, {1, 1, 1}); };
    const auto joint = [&](V3 p, float angle) {
        M4 m = offset(p);
        const float c = std::cos(angle), s = std::sin(angle);
        m.at(1, 1) = m.at(2, 2) = c;
        m.at(1, 2) = -s;
        m.at(2, 1) = s;
        return m;
    };
    auto part = [&](const M4 &pose, V3 size, V3 color, float roughness, MeshType mesh = MeshType::ActorRounded) {
        const M4 model = root * pose * transform({}, size);
        const V3 center{model.at(0, 3), model.at(1, 3), model.at(2, 3)};
        const auto limit = [&](int row) {
            return (std::abs(model.at(row, 0)) + std::abs(model.at(row, 1)) + std::abs(model.at(row, 2))) * .5f;
        };
        scene.objects.push_back({center, {limit(0), limit(1), limit(2)}, mesh,
                                {model, {color.x, color.y, color.z, 1}, {roughness, 0, 0, 0}}});
    };
    constexpr float canvas = actorCanvasRoughness, leather = actorLeatherRoughness, skin = actorSkinRoughness;
    constexpr V3 cap = actorCapColor, rubber{.047f, .047f, .043f};
    const auto box = MeshType::BeveledBox;
    part(offset({0, .939f, 0}), {.326f, .197f, .229f}, palette.trousers, canvas);
    part(offset({0, 1.235f, 0}), {.416f, .537f, .258f}, palette.jacket, canvas);
    part(offset({0, 1.025f, 0}), {.394f, .070f, .254f}, palette.leather, leather);
    part(offset({0, 1.472f, .008f}), {.233f, .108f, .218f}, palette.accent, canvas);
    part(offset({0, 1.533f, .015f}), {.108f, .155f, .108f}, palette.skin, skin);
    part(offset({0, 1.676f, .017f}), {.175f, .235f, .192f}, palette.skin, skin);
    part(offset({0, 1.755f, .011f}), {.188f, .136f, .206f}, cap, canvas);
    part(offset({0, 1.661f, .115f}), {.043f, .055f, .041f}, palette.skin, skin);
    part(offset({0, 1.255f, -.168f}), {.288f, .364f, .161f}, palette.leather, leather, box);
    part(offset({0, 1.367f, -.188f}), {.296f, .105f, .153f}, palette.accent, canvas);
    for (int side : {-1, 1}) {
        // Measurements are in metres from the soles. Adjacent segments overlap at their joint.
        const float stride = walking ? std::sin(walkPhase + (side == 1 ? pi : 0)) : 0;
        part(offset({side * .086f, 1.658f, .010f}), {.032f, .057f, .043f}, palette.skin, skin);
        part(offset({side * .036f, 1.688f, .105f}), {.023f, .016f, .015f}, cap, .46f);
        part(offset({side * .119f, 1.288f, .113f}), {.036f, .350f, .033f}, palette.leather, leather);
        const M4 shoulder = joint({side * .210f, 1.426f, 0}, -.27f * stride);
        part(shoulder * offset({side * .015f, -.126f, 0}), {.146f, .304f, .153f}, palette.jacket, canvas);
        const M4 elbow = shoulder * joint({side * .018f, -.269f, 0}, -.13f - .16f * std::abs(stride));
        part(elbow * offset({side * .010f, -.111f, 0}), {.112f, .252f, .125f}, palette.jacket, canvas);
        part(elbow * offset({side * .012f, -.256f, .005f}), {.074f, .106f, .061f}, palette.skin, skin);
        const M4 hip = joint({side * .102f, .932f, 0}, .34f * stride);
        part(hip * offset({0, -.209f, 0}), {.177f, .481f, .181f}, palette.trousers, canvas);
        const M4 knee = hip * joint({0, -.424f, 0}, std::max(0.f, -stride) * .66f);
        part(knee * offset({0, -.146f, 0}), {.137f, .365f, .146f}, palette.trousers, canvas);
        part(knee * offset({0, -.312f, 0}), {.149f, .233f, .163f}, palette.leather, leather);
        const M4 ankle = knee * offset({0, -.378f, 0});
        part(ankle * offset({0, -.046f, .046f}), {.154f, .135f, .257f}, palette.leather, leather, box);
        part(ankle * offset({0, -.114f, .047f}), {.158f, .030f, .264f}, rubber, .90f);
    }
}
} // namespace pl
