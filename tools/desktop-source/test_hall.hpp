#pragma once
#include "scene.hpp"

namespace pl {
struct HallLight {
    V3 position;
    float radius;
    V3 color;
    float intensity;
};

inline constexpr V3 hallFlameColor{1, .58f, .24f};
inline constexpr std::array<HallLight, 8> hallLights{{
    {{-13.7f, 3.65f, -12.8f}, 6.4f, hallFlameColor, 21},
    {{-13.7f, 3.65f, 12.8f}, 6.4f, hallFlameColor, 21},
    {{13.7f, 3.65f, -12.8f}, 6.4f, hallFlameColor, 21},
    {{13.7f, 3.65f, 12.8f}, 6.4f, hallFlameColor, 21},
    {{0, 9.40f, -17.7f}, 16.f, hallFlameColor, 39},
    {{0, 9.40f, -5.9f}, 16.f, hallFlameColor, 39},
    {{0, 9.40f, 5.9f}, 16.f, hallFlameColor, 39},
    {{0, 9.40f, 17.7f}, 16.f, hallFlameColor, 39},
}};

inline void appendTestHall(Scene &scene) {
    constexpr float halfX = 17, halfZ = 27, wall = .90f, eave = 13.10f, ridge = 16.83f;
    constexpr V3 masonry{.90f, .84f, .73f}, carved{.98f, .94f, .84f}, basalt{.38f, .45f, .47f};
    constexpr V3 oak{.47f, .36f, .27f}, iron{.075f, .091f, .100f}, bronze{.47f, .26f, .11f};
    constexpr auto stone = SurfaceLayer::Stone, ashlar = SurfaceLayer::Masonry;
    constexpr auto cube = MeshType::Cube, bevel = MeshType::BeveledBox, cylinder = MeshType::VineStem;
    auto addStone = [&](V3 at, V3 size, V3 color, SurfaceLayer material, MeshType mesh = MeshType::Cube) {
        scene.add(mesh, at, size, color, .86f, 0, materialPattern(material));
    };
    auto orient = [&](V3 x, V3 y, V3 z) {
        auto &object = scene.objects.back();
        auto &model = object.gpu.model;
        model.at(0, 0) = x.x; model.at(1, 0) = x.y; model.at(2, 0) = x.z;
        model.at(0, 1) = y.x; model.at(1, 1) = y.y; model.at(2, 1) = y.z;
        model.at(0, 2) = z.x; model.at(1, 2) = z.y; model.at(2, 2) = z.z;
        object.half = {(std::abs(x.x) + std::abs(y.x) + std::abs(z.x)) * .5f,
                       (std::abs(x.y) + std::abs(y.y) + std::abs(z.y)) * .5f,
                       (std::abs(x.z) + std::abs(y.z) + std::abs(z.z)) * .5f};
    };
    auto beam = [&](V3 from, V3 to, V3 across, float thickness, float span, V3 color, SurfaceLayer material) {
        const V3 along = unit(to - from);
        const V3 size{length(to - from), thickness, span};
        addStone((from + to) * .5f, size, color, material);
        orient(along * size.x, cross(across, along) * size.y, across * size.z);
    };
    auto rod = [&](V3 from, V3 to, float diameter, V3 color, float roughness, float metallic, float pattern = 0) {
        const V3 along = unit(to - from);
        const V3 across = unit(cross(along, std::abs(along.z) > .85f ? V3{1, 0, 0} : V3{0, 0, 1}));
        const V3 size{diameter, length(to - from), diameter};
        scene.add(cylinder, (from + to) * .5f, size, color, roughness, metallic, pattern);
        orient(across * diameter, along * size.y, cross(across, along) * diameter);
    };
    auto metal = [&](V3 at, V3 size, V3 color) { scene.add(bevel, at, size, color, .43f, .76f, 0); };
    auto flame = [&](V3 at) {
        scene.add(bevel, at, {.105f, .22f, .105f}, {1, .37f, .075f}, .35f, 0, 150);
        scene.objects.back().gpu.surface.w = 1.7f;
    };

    addStone({0, -.54f, 0}, {85, .42f, 94}, {.59f, .56f, .49f}, SurfaceLayer::Soil);
    addStone({0, -.2225f, 0}, {34, .44f, 54}, basalt, stone);
    for (int z = 0; z < 18; ++z)
        for (int x = 0; x < 12; ++x) {
            const float dx = 34.f / 12;
            const V3 tint = V3{.93f, .89f, .80f} * (.89f + .035f * float((3 * x + 7 * z) % 5));
            addStone({-17 + (x + .5f) * dx, -.024f, -27 + (z + .5f) * 3},
                     {dx - .018f, .048f, 2.982f}, tint, stone);
        }
    for (float side : {-1.f, 1.f}) {
        addStone({side * 11.30f, .001f, 0}, {.16f, .006f, 52.15f}, basalt, stone);
        addStone({0, .002f, side * 20.60f}, {22.7f, .007f, .15f}, basalt, stone);
    }

    // Walls sit around the finished floor. The arch courses bound actual voids.
    auto wallPanel = [&](bool sideWall, float plane, float first, float last, float bottom, float top) {
        if (last <= first || top <= bottom) return;
        const float u = (first + last) * .5f, y = (bottom + top) * .5f;
        addStone(sideWall ? V3{plane, y, u} : V3{u, y, plane},
                 sideWall ? V3{wall, top - bottom, last - first} : V3{last - first, top - bottom, wall},
                 masonry, ashlar);
    };
    auto archBay = [&](bool sideWall, float plane, float center, float halfBay,
                       float radius, float sill, float spring) {
        const float left = center - halfBay, right = center + halfBay;
        wallPanel(sideWall, plane, left, right, 0, sill);
        wallPanel(sideWall, plane, left, center - radius, sill, spring);
        wallPanel(sideWall, plane, center + radius, right, sill, spring);
        constexpr int courses = 9;
        for (int row = 0; row < courses; ++row) {
            const float a = pi * row / (2 * courses), b = pi * (row + 1) / (2 * courses);
            const float q = radius * std::max(0.f, std::cos(b));
            const float bottom = spring + radius * std::sin(a), top = spring + radius * std::sin(b);
            wallPanel(sideWall, plane, left, center - q, bottom, top);
            wallPanel(sideWall, plane, center + q, right, bottom, top);
        }
        wallPanel(sideWall, plane, left, right, spring + radius, eave + .04f);

        const float normal = plane - std::copysign(wall * .5f - .04f, plane);
        const auto place = [&](float u, float y) {
            return sideWall ? V3{normal, y, u} : V3{u, y, normal};
        };
        const V3 across = sideWall ? V3{1, 0, 0} : V3{0, 0, 1};
        constexpr int stones = 14;
        const float trimRadius = radius + .14f;
        for (int i = 0; i < stones; ++i) {
            const float a = pi * i / stones + .008f, b = pi * (i + 1) / stones - .008f;
            beam(place(center + trimRadius * std::cos(a), spring + trimRadius * std::sin(a)),
                 place(center + trimRadius * std::cos(b), spring + trimRadius * std::sin(b)),
                 across, .27f, .31f, carved, stone);
        }
        for (float side : {-1.f, 1.f}) {
            const V3 size = sideWall ? V3{.31f, spring - sill, .28f} : V3{.28f, spring - sill, .31f};
            addStone(place(center + side * trimRadius, (sill + spring) * .5f), size, carved, stone);
        }
        if (sill > 0) {
            const V3 size = sideWall ? V3{wall + .26f, .20f, radius * 2 + .75f}
                                     : V3{radius * 2 + .75f, .20f, wall + .26f};
            addStone(place(center, sill - .10f), size, basalt, stone);
        }
    };
    for (float side : {-1.f, 1.f}) {
        for (int bay = 0; bay < 6; ++bay)
            archBay(true, side * (halfX - wall * .5f), -22.5f + 9 * bay, 4.5f, 1.62f, 7.42f, 10.74f);
        const float plane = side * (halfZ - wall * .5f);
        archBay(false, plane, 0, 6, 2.78f, 0, 4.38f);
        archBay(false, plane, -11.5f, 5.5f, 1.45f, 7.42f, 10.74f);
        archBay(false, plane, 11.5f, 5.5f, 1.45f, 7.42f, 10.74f);
        addStone({0, (eave + ridge) * .5f, plane}, {34.02f, ridge - eave, wall}, masonry, ashlar, MeshType::Roof);
        addStone({side * 16.1f, 6.91f, 0}, {.28f, .32f, 52.15f}, basalt, stone);
        addStone({side * 16.08f, 12.76f, 0}, {.55f, .49f, 52.15f}, carved, stone);
        beam({-.065f * side, ridge, 0}, {17.17f * side, eave - .08f, 0}, {0, 0, 1}, .48f, 54.45f,
             {.58f, .60f, .58f}, stone);
    }
    addStone({0, ridge + .16f, 0}, {.46f, .26f, 54.45f}, basalt, stone);

    constexpr std::array<float, 7> piers{-22.4f, -15.4f, -7.5f, 0, 7.5f, 15.4f, 22.4f};
    for (size_t i = 0; i < piers.size(); ++i) {
        const float z = piers[i];
        addStone({0, 12.54f, z}, {33.10f, .42f, .51f}, oak, SurfaceLayer::Timber, bevel);
        for (float side : {-1.f, 1.f}) {
            const float x = 13.14f * side;
            addStone({x, .20f, z}, {1.86f, .40f, 1.86f}, basalt, stone, bevel);
            addStone({x, .66f, z}, {1.47f, .53f, 1.47f}, carved, stone, bevel);
            addStone({x, 6.24f, z}, {1.09f, 10.70f, 1.09f}, i % 2 ? masonry : carved, stone,
                     i % 2 ? bevel : cylinder);
            addStone({x, 11.66f, z}, {1.34f, .32f, 1.34f}, i % 2 ? basalt : carved, stone, bevel);
            addStone({x, 11.94f, z}, {1.72f, .43f, 1.72f}, carved, stone, bevel);
            addStone({x, 12.26f, z}, {1.88f, .25f, 1.88f}, basalt, stone, bevel);
            beam({0, ridge - .32f, z}, {side * 16.53f, eave - .27f, z}, {0, 0, 1}, .31f, .43f, oak, SurfaceLayer::Timber);
            beam({side * 12.75f, 12.71f, z}, {side * 4.8f, 15.30f, z}, {0, 0, 1}, .28f, .31f, oak, SurfaceLayer::Timber);
        }
    }

    for (float side : {-1.f, 1.f}) {
        for (int i = 0; i < 4; ++i) {
            constexpr std::array<float, 4> places{-19, -4.1f, 4.1f, 19};
            const float x = side * 12.65f, z = places[i], front = -side;
            const auto pose = [&](float u, float y, float v = 0) { return V3{x + front * v, y, z - front * u}; };
            const auto statue = [&](float u, float y, float v, V3 size, MeshType mesh = MeshType::Sphere) {
                addStone(pose(u, y, v), {size.z, size.y, size.x}, carved, stone, mesh);
            };
            addStone({x, .13f, z}, {1.82f, .26f, 1.83f}, basalt, stone, bevel);
            addStone({x, .70f, z}, {1.37f, .89f, 1.35f}, masonry, ashlar, bevel);
            addStone({x, 1.20f, z}, {1.63f, .22f, 1.59f}, carved, stone, bevel);
            if (i == 1 || i == 2) {
                // Draped bust and raised head face the central aisle.
                statue(0, 1.69f, 0, {1.07f, .79f, .63f});
                statue(0, 2.16f, .04f, {.29f, .54f, .31f});
                statue(0, 2.54f, .09f, {.56f, .76f, .61f});
                statue(0, 2.50f, .38f, {.156f, .24f, .16f}, bevel);
            } else {
                // A robed figure carries its orb on either side of the nave.
                statue(0, 1.93f, 0, {.84f, 1.24f, .62f}, bevel);
                statue(0, 2.69f, 0, {1.06f, .98f, .65f});
                statue(0, 3.31f, .03f, {.45f, .62f, .51f});
                const float arm = i == 0 ? -1.f : 1.f;
                rod(pose(arm * .36f, 2.96f), pose(arm * .55f, 2.37f, .39f), .22f, carved, .83f, 0,
                    materialPattern(stone));
                rod(pose(-arm * .34f, 2.95f), pose(-arm * .38f, 2.23f, -.06f), .23f, carved, .83f, 0,
                    materialPattern(stone));
                statue(arm * .55f, 2.47f, .43f, {.33f, .33f, .33f});
            }
        }
    }

    for (size_t i = 0; i < hallLights.size(); ++i) {
        const V3 light = hallLights[i].position;
        if (i < 4) {
            metal({light.x, .14f, light.z}, {.64f, .28f, .64f}, iron);
            rod({light.x, .25f, light.z}, light - V3{0, .24f, 0}, .12f, iron, .46f, .78f);
            metal(light - V3{0, .31f, 0}, {.45f, .14f, .45f}, bronze);
            metal(light + V3{0, .35f, 0}, {.47f, .12f, .47f}, iron);
            for (float dx : {-.17f, .17f}) for (float dz : {-.17f, .17f})
                rod(light + V3{dx, -.24f, dz}, light + V3{dx, .35f, dz}, .035f, iron, .43f, .78f);
            flame(light);
        } else {
            auto ringPoint = [&](int n) {
                const float a = 2 * pi * n / 16;
                return light + V3{1.62f * std::cos(a), -.36f, 1.62f * std::sin(a)};
            };
            const V3 hub = light + V3{0, 1.49f, 0};
            rod(hub, {0, ridge - .20f, light.z}, .068f, iron, .45f, .76f);
            metal(hub, {.24f, .31f, .24f}, bronze);
            for (int n = 0; n < 16; ++n) {
                const V3 a = ringPoint(n);
                rod(a, ringPoint(n + 1), .094f, bronze, .43f, .76f);
                if (n % 4 == 0) rod(a, hub, .045f, iron, .42f, .78f);
                if (n % 2 != 0) continue;
                metal(a + V3{0, .12f, 0}, {.24f, .16f, .24f}, iron);
                scene.add(bevel, a + V3{0, .26f, 0}, {.10f, .18f, .10f}, {.87f, .74f, .43f}, .79f, 0, 0);
                flame(a + V3{0, .41f, 0});
            }
        }
    }
}
} // namespace pl
