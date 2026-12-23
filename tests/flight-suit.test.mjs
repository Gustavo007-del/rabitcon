import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { Group } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { fitSuit } from '../src/flight-suit.js'

test('flight gear locks onto the rig, reverses cleanly and stows without duplicates',async()=>{
  const bytes=await readFile(new URL('../public/models/flight-suit.glb',import.meta.url))
  const {scene}=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length),'')
  const body=new Group(),pack=new Group(),bones={}
  for(const key of ['Chest','Head','ThighL','ThighR','ArmL','ArmR']){
    bones[key]=new Group()
    body.add(bones[key])
  }
  body.add(pack)
  const suit=fitSuit(scene,bones,pack,.72/1.819)
  const get=name=>body.getObjectByName(name)
  assert.equal(get('Goggles'),undefined)
  suit.pose(.50)
  const rim=get('Goggles'),lens=get('Lenses')
  rim.updateMatrix()
  const partial=rim.matrix.clone()
  assert.equal(rim.parent,bones.Head)
  assert.ok(rim.rotation.x<0)
  assert.equal(get('WingL').visible,false)
  suit.pose(1)
  assert.ok(Math.abs(rim.rotation.x)<1e-8)
  assert.equal(lens.rotation.x,rim.rotation.x)
  assert.equal(get('CuffL').parent,bones.ArmL)
  assert.equal(get('GuardR').parent,bones.ThighR)
  const wing=get('WingR'),pitch=wing.rotation.x
  assert.ok(wing.visible)
  pack.rotation.x=-.6
  suit.pose(1)
  assert.ok(wing.rotation.x<pitch)
  suit.pose(.50)
  rim.updateMatrix()
  assert.ok(rim.matrix.equals(partial))
  suit.pose(0)
  for(const mesh of scene.children)assert.equal(get(mesh.name),undefined)
  suit.pose(.33)
  suit.pose(1)
  assert.equal(get('Goggles'),rim)
  assert.equal(bones.Head.children.length,3)
  suit.dispose()
  for(const group of body.children)assert.equal(group.children.length,0)
})
