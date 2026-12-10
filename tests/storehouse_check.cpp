#include "../tools/desktop-source/construction.hpp"
#ifdef NDEBUG
#undef NDEBUG
#endif
#include <cassert>
#include <iostream>

namespace {
using namespace pl;

bool close(float a, float b) { return std::abs(a - b) < .001f; }

bool contains(const Object &object, V3 p) {
    const V3 delta = p - object.center;
    for (int c = 0; c < 3; ++c) {
        const auto &m = object.gpu.model;
        const V3 axis{m.at(0, c), m.at(1, c), m.at(2, c)};
        if (std::abs(dot(delta, axis)) >= .5f * dot(axis, axis))
            return false;
    }
    return true;
}

bool solid(const Scene &scene, V3 point) {
    return std::any_of(scene.objects.begin(), scene.objects.end(), [&](const Object &object) {
        return object.mesh == MeshType::BeveledBox && contains(object, point);
    });
}

struct Face {
    V3 center, normal;
    std::array<V3, 2> axes;
    std::array<float, 2> halves;
    float reach(V3 axis) const {
        return std::abs(dot(axis, axes[0])) * halves[0] +
               std::abs(dot(axis, axes[1])) * halves[1];
    }
};

void checkFaceJoints(const Scene &scene) {
    // BeveledBox has a flat rectangle with a .061 bevel on each edge. Check
    // all parallel, same-facing rectangles, including angled brace faces.
    constexpr float flatHalf = .439f, epsilon = .00002f;
    std::vector<Face> faces;
    for (const auto &part : scene.objects) {
        if (part.mesh != MeshType::BeveledBox)
            continue;
        const auto &m = part.gpu.model;
        const V3 columns[]{{m.at(0, 0), m.at(1, 0), m.at(2, 0)},
                           {m.at(0, 1), m.at(1, 1), m.at(2, 1)},
                           {m.at(0, 2), m.at(1, 2), m.at(2, 2)}};
        for (int face = 0; face < 3; ++face)
            for (float sign : {-1.f, 1.f}) {
                const V3 a = columns[(face + 1) % 3], b = columns[(face + 2) % 3];
                faces.push_back({part.center + columns[face] * (sign * .5f),
                                 unit(columns[face]) * sign, {unit(a), unit(b)},
                                 {length(a) * flatHalf, length(b) * flatHalf}});
            }
    }
    for (size_t i = 0; i < faces.size(); ++i)
        for (size_t j = i + 1; j < faces.size(); ++j) {
            const auto &a = faces[i], &b = faces[j];
            const V3 delta = b.center - a.center;
            if (dot(a.normal, b.normal) < .999999f || std::abs(dot(a.normal, delta)) > epsilon)
                continue;
            const auto separate = [&](V3 axis) {
                return std::abs(dot(axis, delta)) >= a.reach(axis) + b.reach(axis) - epsilon;
            };
            const bool disjoint = std::any_of(a.axes.begin(), a.axes.end(), separate) ||
                                  std::any_of(b.axes.begin(), b.axes.end(), separate);
            assert(disjoint && "coplanar finish faces overlap");
        }
}

void checkStorehouse(int bays) {
    const Scene scene = makeBuildingScene(BuildingForm::Storehouse, bays);
    const float depth = bays * storehouseBayLength, front = depth * .5f;
    const float timber = materialPattern(SurfaceLayer::Timber);
    const float stone = materialPattern(SurfaceLayer::Stone);
    int posts = 0, braces = 0, portals = 0;
    std::vector<const Object *> boards, middleRow;
    const Object *ramp = nullptr;
    for (const auto &part : scene.objects) {
        if (part.mesh != MeshType::BeveledBox)
            continue;
        const auto &m = part.gpu.model;
        const V3 x{m.at(0, 0), m.at(1, 0), m.at(2, 0)};
        const V3 y{m.at(0, 1), m.at(1, 1), m.at(2, 1)};
        const V3 z{m.at(0, 2), m.at(1, 2), m.at(2, 2)};
        assert(dot(cross(x, y), z) > 0);
        if (part.gpu.surface.z == stone && part.center.z > front)
            ramp = &part;
        if (part.gpu.surface.z != timber)
            continue;
        if (close(std::abs(part.center.x), 3.60f) && close(y.y, 3.43f))
            ++posts;
        if (close(std::abs(part.center.x), 3.60f) && close(std::abs(x.z), storehouseBayLength - .15f))
            ++braces;
        if (close(part.center.x, 0) && close(x.x, 7.46f) && close(part.center.y, 3.80f))
            ++portals;
        if (close(y.y, .052f) && close(x.x, .356f)) {
            boards.push_back(&part);
            if (close(part.center.x, .18f))
                middleRow.push_back(&part);
        }
    }
    assert(posts == 2 * (bays + 1) && braces == 2 * bays && portals == bays + 1);
    assert(boards.size() == size_t(20 * bays) && middleRow.size() == size_t(bays));
    for (const auto *a : boards)
        for (const auto *b : boards)
            if (a != b) {
                const float gapX = std::abs(a->center.x - b->center.x) - a->half.x - b->half.x;
                const float gapZ = std::abs(a->center.z - b->center.z) - a->half.z - b->half.z;
                assert(std::max(gapX, gapZ) >= .0039f && "leave a joint between plank bodies");
            }
    assert(close(middleRow.front()->center.z - middleRow.front()->half.z, -front - .12f));
    assert(close(middleRow.back()->center.z + middleRow.back()->half.z, front + .12f));
    checkFaceJoints(scene);
    for (int i = 0; i <= bays; ++i) {
        const float z = -front + i * storehouseBayLength;
        for (float side : {-1.f, 1.f}) {
            assert(solid(scene, {side * 3.6f, .52f, z}));
            assert(solid(scene, {side * 3.58f, 3.8f, z}));
        }
        assert(solid(scene, {0, 3.8f, z}));
    }
    for (float z = -front + .01f; z < front; z += .07f) {
        for (float x : {-3.51f, 0.f, 3.51f})
            assert(solid(scene, {x, .48f, z}));
        for (float side : {-1.f, 1.f})
            assert(solid(scene, {side * 3.6f, 1.2f, z}));
    }
    for (float x : {-1.35f, 0.f, 1.35f}) {
        for (float z = front - .4f; z < front + .32f; z += .07f) {
            for (float y : {.6f, 1.45f, 2.5f, 3.25f})
                assert(!solid(scene, {x, y, z}));
        }
    }
    for (float z = -front - .4f; z < front + .43f; z += .08f)
        assert(solid(scene, {0, 5.69f, z}));
    assert(ramp);
    const auto sill = ramp->gpu.model * V4{-.5f, .5f, 0, 1};
    const auto toe = ramp->gpu.model * V4{.5f, .5f, 0, 1};
    assert(close(sill.y, .50f) && close(sill.z, front + .03f));
    assert(close(toe.z, front + storehouseRampLength) && toe.y < shoreHeight(-1.56f, toe.z));
    const float grade = (sill.y - toe.y) / (toe.z - sill.z);
    assert(grade > 0 && grade < .21f);
    std::cout << bays << " bays / " << depth << " m / " << scene.objects.size() << " instances\n";
}
} // namespace

int main() {
    for (int bays : {2, 3, 4})
        checkStorehouse(bays);
    try {
        makeBuildingScene(BuildingForm::Storehouse, 1);
        assert(false && "invalid bay count accepted");
    } catch (const std::invalid_argument &) {
    }
}
