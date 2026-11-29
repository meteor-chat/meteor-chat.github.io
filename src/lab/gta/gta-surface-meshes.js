import * as THREE from "three";
import { SURFACE_LIFT, WORLD_HALF, heightAt } from "./gta-road-graph.js";
import {
    appendDataToCollider,
    buildRoadNetworkData,
    buildSafehouseApronData,
    buildWedgeRampData,
    finalizeCollisionSectors
} from "./gta-surface-math.js";

function geoFromData(data) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(data.positions, 3));
    if (data.uvs) geo.setAttribute("uv", new THREE.BufferAttribute(data.uvs, 2));
    if (data.indices && data.indices.length >= 3) geo.setIndex(data.indices);
    geo.computeVertexNormals();
    return geo;
}

export function buildTerrainMesh(pbrSand) {
    const size = WORLD_HALF * 2;
    const segs = 192;
    const geo = new THREE.PlaneGeometry(size, size, segs, segs);
    geo.rotateX(-Math.PI * 0.5);
    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const c = new THREE.Color();
    for (let i = 0; i < pos.count; i += 1) {
        const x = pos.getX(i);
        const z = pos.getZ(i);
        const y = heightAt(x, z);
        pos.setY(i, y + SURFACE_LIFT.terrainOffset);
        if (z > 282) c.setHex(0xdcc79c);
        else if (z < -280) c.setHex(0x4b6539);
        else c.setHex(0x63686f);
        colors[i * 3] = c.r;
        colors[i * 3 + 1] = c.g;
        colors[i * 3 + 2] = c.b;
    }
    geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({
        vertexColors: true,
        normalMap: pbrSand ? pbrSand.normalMap : null,
        normalScale: new THREE.Vector2(0.4, 0.4),
        roughness: 0.92,
        metalness: 0.02
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    return mesh;
}

export function buildWedgeRampGeometry(r) {
    return geoFromData(buildWedgeRampData(r));
}

export function buildSafehouseApronGeometry(sh) {
    return geoFromData(buildSafehouseApronData(sh));
}

export function appendGeometryToCollider(bucket, geo) {
    const pos = geo.attributes.position;
    if (!pos) return;
    appendDataToCollider(bucket, {
        positions: pos.array,
        indices: geo.index ? geo.index.array : null
    });
}

export function buildRoadNetworkGeometry() {
    const dataNet = buildRoadNetworkData();
    const mapBuckets = (buckets) => buckets.map((list) => list.map((d) => geoFromData(d)));
    return {
        roadBuckets: mapBuckets(dataNet.roadBuckets),
        interBuckets: mapBuckets(dataNet.interBuckets),
        walkBuckets: mapBuckets(dataNet.walkBuckets),
        curbBuckets: mapBuckets(dataNet.curbBuckets),
        colliders: dataNet.colliders
    };
}

export { finalizeCollisionSectors };
