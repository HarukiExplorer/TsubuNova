/*!
 * @pixi/3d - v0.2.1
 * https://github.com/pixijs/3d
 * @pixi/3d is licensed under the MIT License.
 */
import{BindGroup as e,Buffer as t,BufferImageSource as n,BufferUsage as r,Color as i,DEG_TO_RAD as a,DOMAdapter as o,EventEmitter as s,Geometry as c,Mesh as l,Point as u,Rectangle as d,RenderTexture as f,RendererType as p,Shader as m,State as h,Texture as g,Ticker as _,UPDATE_PRIORITY as v,UniformGroup as y,definedProps as b,isMobile as x,unsafeEvalSupported as S}from"pixi.js";import{BaseMaterial3D as C,Box as w,Camera3D as ee,ConeGeometry as te,Container3D as T,CubeGeometry as E,CylinderGeometry as D,DrawModeBit as O,FlatMaterial as k,FullscreenPass as A,Geometry3D as ne,MESH3D_LANE_VISIBILITY as re,Matrix4 as j,Mesh3D as ie,MeshPass as ae,ParticleContainer3D as oe,Pass3D as se,Plane as ce,PlaneGeometry as le,PostEffect as ue,Quaternion as M,Ray as de,RenderPassBit as N,ShadedRenderPass as fe,SphereGeometry as pe,Spherical as me,TorusGeometry as he,Vector2 as P,Vector3 as F,alphaMaskBit as ge,baseAlphaBit as _e,baseColorTextureBit as ve,cascadeCountFor as ye,castsShadowThisFrame as be,clamp as I,collectAttributes as xe,computeBoundsFromPositions as Se,createLightingBit as Ce,expectShape as we,floatRgbFormat as Te,getAttributeFormat as Ee,packParticleColor as De,particleAlphaOverLifeBit as Oe,particleColorOverLifeBit as ke,particleFlipbookOverLifeBit as Ae,particleFlipbookRateBit as je,particleLifetimeBit as Me,particleMotionBit as Ne,particleSizeOverLifeBit as Pe,particleSpinBit as Fe,passthroughFragment as Ie,resolveCullProducer as Le,seededRandom as Re,stateFor3D as ze,transformFrustumToBatch as Be,unorm16 as Ve,unorm8 as He,updateRateFor as Ue,updateTransformBackwards3D as We,uvTransformBit as Ge}from"./pixijs-3d.min.mjs";const Ke=new F,qe=new M,Je=new M,Ye=new F(0,1,0),Xe=new F(1,0,0);var Ze=class e extends s{static defaultOptions={yaw:0,pitch:0,enabled:!0,autoUpdate:!0,pointerLock:!1,preventContextMenu:!0,keyboard:!0,moveSpeed:5,lookSpeed:.002,maxPitch:Math.PI*.49};view;enabled;pointerLock;preventContextMenu;moveSpeed=0;lookSpeed=0;maxPitch=0;move=new F;_yaw=0;_pitch=0;_orientation=new M;_autoUpdate=!1;_keyboard=!1;_keys=/* @__PURE__ */ new Set;_lockTarget=null;_locked=!1;_dragPointer=null;_lastX=0;_lastY=0;constructor(t){super();let n={...e.defaultOptions,...b(t)};this.view=t.view,this.enabled=n.enabled,this.pointerLock=n.pointerLock,this.preventContextMenu=n.preventContextMenu,this.moveSpeed=n.moveSpeed,this.lookSpeed=n.lookSpeed,this.maxPitch=n.maxPitch,this._yaw=n.yaw,this._pitch=I(n.pitch,-this.maxPitch,this.maxPitch),n.position&&this.camera.position.copyFrom(n.position);let r=this.view;r.on(`pointerdown`,this._onPointerDown),r.on(`globalpointermove`,this._onPointerMove),r.on(`pointerup`,this._onPointerUp),r.on(`pointerupoutside`,this._onPointerUp),r.on(`pointercancel`,this._onPointerUp),r.on(`contextmenu`,this._onContextMenu),document.addEventListener(`pointerlockchange`,this._onLockChange),this.keyboard=n.keyboard,this.autoUpdate=n.autoUpdate,this._applyOrientation()}get camera(){return this.view.camera}get yaw(){return this._yaw}set yaw(e){this._yaw=e,this._applyOrientation()}get pitch(){return this._pitch}set pitch(e){this._pitch=I(e,-this.maxPitch,this.maxPitch),this._applyOrientation()}get locked(){return this._locked}get keyboard(){return this._keyboard}set keyboard(e){e!==this._keyboard&&(this._keyboard=e,e?(window.addEventListener(`keydown`,this._onKeyDown),window.addEventListener(`keyup`,this._onKeyUp),window.addEventListener(`blur`,this._onBlur)):(window.removeEventListener(`keydown`,this._onKeyDown),window.removeEventListener(`keyup`,this._onKeyUp),window.removeEventListener(`blur`,this._onBlur),this._keys.clear()))}get autoUpdate(){return this._autoUpdate}set autoUpdate(e){e!==this._autoUpdate&&(this._autoUpdate=e,e?_.shared.add(this._onTick,void 0,v.HIGH):_.shared.remove(this._onTick))}destroy(){this.autoUpdate=!1,this.keyboard=!1;let e=this.view;e.off(`pointerdown`,this._onPointerDown),e.off(`globalpointermove`,this._onPointerMove),e.off(`pointerup`,this._onPointerUp),e.off(`pointerupoutside`,this._onPointerUp),e.off(`pointercancel`,this._onPointerUp),e.off(`contextmenu`,this._onContextMenu),document.removeEventListener(`pointerlockchange`,this._onLockChange),this._locked&&document.exitPointerLock(),this._lockTarget=null,this._dragPointer=null,this.removeAllListeners()}update(e){if(!this.enabled)return!1;let t=this._keys,n=this.move.x,r=this.move.y,i=this.move.z;if((t.has(`KeyW`)||t.has(`ArrowUp`))&&(i+=1),(t.has(`KeyS`)||t.has(`ArrowDown`))&&--i,(t.has(`KeyD`)||t.has(`ArrowRight`))&&(n+=1),(t.has(`KeyA`)||t.has(`ArrowLeft`))&&--n,t.has(`Space`)&&(r+=1),(t.has(`ShiftLeft`)||t.has(`ShiftRight`))&&--r,n===0&&r===0&&i===0)return!1;let a=this.moveSpeed*(e?e.deltaMS/1e3:1/60),o=this.camera.position;return Ke.set(n,0,-i).applyQuaternion(this._orientation),o.set(o.x+Ke.x*a,o.y+(Ke.y+r)*a,o.z+Ke.z*a),this.emit(`change`),!0}_onTick=e=>{this.update(e)};_look(e,t){(e!==0||t!==0)&&(this._yaw-=e*this.lookSpeed,this._pitch=I(this._pitch-t*this.lookSpeed,-this.maxPitch,this.maxPitch),this._applyOrientation())}_applyOrientation(){qe.setFromAxisAngle(Ye,this._yaw),Je.setFromAxisAngle(Xe,this._pitch),this._orientation.copyFrom(qe).multiply(Je).normalize(),this.camera.quaternion.copyFrom(this._orientation),this.emit(`change`)}_onPointerDown=e=>{if(this.enabled){if(this.pointerLock&&!this._locked&&e.pointerType===`mouse`){let t=e.nativeEvent.target;t instanceof Element&&(this._lockTarget=t,t.requestPointerLock())}else this._dragPointer===null&&(this._dragPointer=e.pointerId,this._lastX=e.global.x,this._lastY=e.global.y)}};_onPointerMove=e=>{if(!this.enabled)return;if(this._locked){this._look(e.movement.x,e.movement.y);return}if(e.pointerId!==this._dragPointer)return;let t=e.global.x,n=e.global.y;this._look(t-this._lastX,n-this._lastY),this._lastX=t,this._lastY=n};_onPointerUp=e=>{e.pointerId===this._dragPointer&&(this._dragPointer=null)};_onContextMenu=e=>{this.enabled&&this.preventContextMenu&&e.preventDefault()};_onLockChange=()=>{let e=this._lockTarget!==null&&document.pointerLockElement===this._lockTarget;e!==this._locked&&(this._locked=e,e?(this._dragPointer=null,this.emit(`lock`)):(this._keys.clear(),this.emit(`unlock`)))};_onKeyDown=e=>{this._keys.add(e.code)};_onKeyUp=e=>{this._keys.delete(e.code)};_onBlur=()=>{this._keys.clear()}};const Qe=1e-6,L=2*Math.PI,$e=Math.cos(Math.PI/180*70),et=new F(0,1,0),R=new F,tt=new ce,nt=new de,rt=new F,it=new F,at=new F;var ot=class e extends s{static defaultOptions={enabled:!0,autoUpdate:!0,minDistance:0,maxDistance:1/0,minZoom:0,maxZoom:1/0,minPolarAngle:0,maxPolarAngle:Math.PI,minAzimuthAngle:-1/0,maxAzimuthAngle:1/0,enableDamping:!1,dampingFactor:.05,enableZoom:!0,zoomSpeed:1,enableRotate:!0,rotateSpeed:1,enablePan:!0,panSpeed:1,screenSpacePanning:!0,zoomToCursor:!1,autoRotate:!1,autoRotateSpeed:2,mouseButtons:{left:`rotate`,middle:`zoom`,right:`pan`},touches:{one:`rotate`,two:`zoom-pan`},preventContextMenu:!0};view;enabled;target=new F;minDistance=0;maxDistance=0;minZoom=0;maxZoom=0;minPolarAngle=0;maxPolarAngle=0;minAzimuthAngle=0;maxAzimuthAngle=0;enableDamping;dampingFactor=0;enableZoom;zoomSpeed=0;enableRotate;rotateSpeed=0;enablePan;panSpeed=0;screenSpacePanning;zoomToCursor;autoRotate;autoRotateSpeed=0;mouseButtons;touches;preventContextMenu;_up=new F(0,1,0);_quat=new M;_quatInverse=new M;_autoUpdate=!1;_gesture=`none`;_savedTarget=new F;_savedPosition=new F;_savedZoom=1;_lastPosition=new F;_lastQuaternion=new M;_lastTarget=new F;_emittingChange=!1;_spherical=new me;_sphericalDelta=new me;_scale=1;_panOffset=new F;_rotateStart=new P;_rotateEnd=new P;_rotateDelta=new P;_panStart=new P;_panEnd=new P;_panDelta=new P;_pinchStart=0;_pinchCenter=new P;_zoomStartY=0;_zoomDirection=new F;_zoomCursorGlobal=new P;_performCursorZoom=!1;_pointers=[];_pointerPositions=/* @__PURE__ */ new Map;_local=new P;constructor(t){super();let n={...e.defaultOptions,...b(t)};this.view=t.view,this.enabled=n.enabled,this.minDistance=n.minDistance,this.maxDistance=n.maxDistance,this.minZoom=n.minZoom,this.maxZoom=n.maxZoom,this.minPolarAngle=n.minPolarAngle,this.maxPolarAngle=n.maxPolarAngle,this.minAzimuthAngle=n.minAzimuthAngle,this.maxAzimuthAngle=n.maxAzimuthAngle,this.enableDamping=n.enableDamping,this.dampingFactor=n.dampingFactor,this.enableZoom=n.enableZoom,this.zoomSpeed=n.zoomSpeed,this.enableRotate=n.enableRotate,this.rotateSpeed=n.rotateSpeed,this.enablePan=n.enablePan,this.panSpeed=n.panSpeed,this.screenSpacePanning=n.screenSpacePanning,this.zoomToCursor=n.zoomToCursor,this.autoRotate=n.autoRotate,this.autoRotateSpeed=n.autoRotateSpeed,this.mouseButtons={...e.defaultOptions.mouseButtons,...t.mouseButtons},this.touches={...e.defaultOptions.touches,...t.touches},this.preventContextMenu=n.preventContextMenu,n.target&&this.target.copyFrom(n.target),this.up=n.up??et,this.saveState();let r=this.view;r.on(`pointerdown`,this._onPointerDown),r.on(`globalpointermove`,this._onPointerMove),r.on(`pointerup`,this._onPointerUp),r.on(`pointerupoutside`,this._onPointerUp),r.on(`pointercancel`,this._onPointerUp),r.on(`wheel`,this._onWheel),r.on(`contextmenu`,this._onContextMenu),this.autoUpdate=n.autoUpdate,this.update()}get camera(){return this.view.camera}get up(){return this._up}set up(e){this._up.copyFrom(e).normalize(),this._quat.setFromUnitVectors(this._up,et),this._quatInverse.copyFrom(this._quat).inverse()}get autoUpdate(){return this._autoUpdate}set autoUpdate(e){e!==this._autoUpdate&&(this._autoUpdate=e,e?_.shared.add(this._onTick,void 0,v.HIGH):_.shared.remove(this._onTick))}get polarAngle(){return this._spherical.phi}get azimuthAngle(){return this._spherical.theta}get distance(){return R.copyFrom(this.camera.position).distanceTo(this.target)}destroy(){this.autoUpdate=!1;let e=this.view;e.off(`pointerdown`,this._onPointerDown),e.off(`globalpointermove`,this._onPointerMove),e.off(`pointerup`,this._onPointerUp),e.off(`pointerupoutside`,this._onPointerUp),e.off(`pointercancel`,this._onPointerUp),e.off(`wheel`,this._onWheel),e.off(`contextmenu`,this._onContextMenu),this._pointers=null,this._pointerPositions=null,this._gesture=`none`,this.removeAllListeners()}saveState(){this._savedTarget.copyFrom(this.target),this._savedPosition.copyFrom(this.camera.position),this._savedZoom=this.camera.zoom}reset(){this.target.copyFrom(this._savedTarget),this.camera.position.copyFrom(this._savedPosition),this.camera.zoom=this._savedZoom,this._emitChange(),this.update(),this._gesture=`none`}rotate(e,t){this._sphericalDelta.theta-=e,this._sphericalDelta.phi-=t,this.update()}pan(e,t){this._pan(e,t),this.update()}zoom(e){this._scale/=e,this.update()}update(e){let t=this.camera;if(R.copyFrom(t.position).subtract(this.target),R.applyQuaternion(this._quat),this._spherical.setFromPoint3D(R),this.autoRotate&&this._gesture===`none`){let t=e?e.deltaTime:1;this._sphericalDelta.theta-=L/3600*this.autoRotateSpeed*t}this.enableDamping?(this._spherical.theta+=this._sphericalDelta.theta*this.dampingFactor,this._spherical.phi+=this._sphericalDelta.phi*this.dampingFactor):(this._spherical.theta+=this._sphericalDelta.theta,this._spherical.phi+=this._sphericalDelta.phi);let n=this.minAzimuthAngle,r=this.maxAzimuthAngle;isFinite(n)&&isFinite(r)&&(n<-Math.PI?n+=L:n>Math.PI&&(n-=L),r<-Math.PI?r+=L:r>Math.PI&&(r-=L),n<=r?this._spherical.theta=I(this._spherical.theta,n,r):this._spherical.theta=this._spherical.theta>(n+r)/2?Math.max(n,this._spherical.theta):Math.min(r,this._spherical.theta)),this._spherical.phi=I(this._spherical.phi,this.minPolarAngle,this.maxPolarAngle),this._spherical.makeSafe(),this.enableDamping?this.target.addScaledVector(this._panOffset,this.dampingFactor):this.target.add(this._panOffset);let i=!1;if(this.zoomToCursor&&this._performCursorZoom||t.mode===`orthographic`)this._spherical.radius=this._clampDistance(this._spherical.radius);else{let e=this._spherical.radius;this._spherical.radius=this._clampDistance(this._spherical.radius*this._scale),i=e!==this._spherical.radius}if(R.setFromSpherical(this._spherical),R.applyQuaternion(this._quatInverse),t.position.set(this.target.x+R.x,this.target.y+R.y,this.target.z+R.z),t.lookAt(this.target),this.enableDamping?(this._sphericalDelta.theta*=1-this.dampingFactor,this._sphericalDelta.phi*=1-this.dampingFactor,this._panOffset.multiplyScalar(1-this.dampingFactor)):(this._sphericalDelta.set(0,0,0),this._panOffset.set(0,0,0)),this.zoomToCursor&&this._performCursorZoom){let e;if(t.mode===`perspective`){let n=R.magnitude();e=this._clampDistance(n*this._scale);let r=n-e;t.position.set(t.position.x+this._zoomDirection.x*r,t.position.y+this._zoomDirection.y*r,t.position.z+this._zoomDirection.z*r),t.lookAt(this.target),i=!!r}else{let n=t.zoom;it.copyFrom(this.view.screenToRay(this._zoomCursorGlobal,nt).origin),t.zoom=I(t.zoom/this._scale,this.minZoom,this.maxZoom),i=n!==t.zoom,this.view.screenToRay(this._zoomCursorGlobal,nt),t.position.add(it).subtract(nt.origin),e=R.magnitude()}if(rt.copyFrom(t.position),this.screenSpacePanning)this.target.set(0,0,-1).transformDirection(t.worldTransform).multiplyScalar(e).add(rt);else if(it.copyFrom(rt),at.set(0,0,-1).transformDirection(t.worldTransform),Math.abs(this._up.dot(at))<$e)t.lookAt(this.target);else{tt.setFromNormalAndCoplanarPoint(this._up,this.target);let e=at.dot(tt.normal);if(Math.abs(e)>Qe){let t=-(it.dot(tt.normal)+tt.constant)/e;t>=0&&this.target.copyFrom(it).addScaledVector(at,t)}}}else if(t.mode===`orthographic`){let e=t.zoom;t.zoom=I(t.zoom/this._scale,this.minZoom,this.maxZoom),i=e!==t.zoom}return this._scale=1,this._performCursorZoom=!1,i||this._lastPosition.distanceToSquared(t.position)>Qe||8*(1-this._lastQuaternion.dot(t.quaternion))>Qe||this._lastTarget.distanceToSquared(this.target)>Qe?(this._lastPosition.copyFrom(t.position),this._lastQuaternion.copyFrom(t.quaternion),this._lastTarget.copyFrom(this.target),this._emitChange(),!0):!1}_emitChange(){if(!this._emittingChange){this._emittingChange=!0;try{this.emit(`change`)}finally{this._emittingChange=!1}}}_onTick=e=>{this.update(e)};_viewportHeight(){return this.view.height*this.camera.viewport.height}_viewportWidth(){return this.view.width*this.camera.viewport.width}_zoomScale(e){return .95**(this.zoomSpeed*Math.abs(e*.01))}_rotateBy(e,t){let n=this._viewportHeight();this._sphericalDelta.theta-=L*e/n,this._sphericalDelta.phi-=L*t/n}_panLeft(e,t){R.setFromMatrixColumn(t,0),R.multiplyScalar(-e),this._panOffset.add(R)}_panUp(e,t){this.screenSpacePanning?R.setFromMatrixColumn(t,1):(R.setFromMatrixColumn(t,0),this._up.cross(R,R)),R.multiplyScalar(e),this._panOffset.add(R)}_pan(e,t){let n=this.camera,r=this._viewportHeight();if(n.mode===`perspective`){R.copyFrom(n.position).subtract(this.target);let i=R.magnitude()*n._tanHalfFovY();this._panLeft(2*e*i/r,n.worldTransform),this._panUp(2*t*i/r,n.worldTransform)}else{let i=this._viewportWidth(),a=2*n.orthographicSize/n.zoom;this._panLeft(e*a/i,n.worldTransform),this._panUp(t*a*(r/i)/r,n.worldTransform)}}_clampDistance(e){return I(e,this.minDistance,this.maxDistance)}_setZoomCursor(e){this.zoomToCursor&&(this._performCursorZoom=!0,this._zoomCursorGlobal.copyFrom(e),this.view.screenToRay(e,nt),this._zoomDirection.copyFrom(nt.direction))}_toLocal(e){return this.view.toLocal(e.global,void 0,this._local,!0),this._local}_trackPointer(e,t){let n=this._pointerPositions.get(e);n===void 0&&(n=new P,this._pointerPositions.set(e,n)),n.copyFrom(t)}_otherPointer(e){let t=e===this._pointers[0]?this._pointers[1]:this._pointers[0];return this._pointerPositions.get(t)}_touchCenter(e,t,n){if(this._pointers.length===1)return n.copyFrom(t);let r=this._otherPointer(e);return n.set(.5*(t.x+r.x),.5*(t.y+r.y))}_touchSpread(e,t){let n=this._otherPointer(e),r=t.x-n.x,i=t.y-n.y;return Math.sqrt(r*r+i*i)}_onPointerDown=e=>{if(!this.enabled||this._pointers.includes(e.pointerId))return;this._pointers.push(e.pointerId);let t=this._toLocal(e);e.pointerType===`touch`?this._startTouch(e.pointerId,t):this._startMouse(e,t)};_onPointerMove=e=>{if(!this.enabled||!this._pointers.includes(e.pointerId))return;let t=this._toLocal(e);e.pointerType===`touch`?this._moveTouch(e.pointerId,t):this._moveMouse(t)};_onPointerUp=e=>{let t=this._pointers.indexOf(e.pointerId);if(t!==-1){if(this._pointers.splice(t,1),this._pointerPositions.delete(e.pointerId),this._pointers.length===0)this._gesture=`none`,this.emit(`end`);else if(this._pointers.length===1){let e=this._pointers[0];this._startTouch(e,this._pointerPositions.get(e))}}};_onWheel=e=>{if(!this.enabled||!this.enableZoom||this._gesture!==`none`)return;let t=e.deltaY;e.deltaMode===1?t*=16:e.deltaMode===2&&(t*=100),e.ctrlKey&&(t*=10),this.emit(`start`),this._setZoomCursor(e.global),t<0?this._scale*=this._zoomScale(t):t>0&&(this._scale/=this._zoomScale(t)),this.update(),this.emit(`end`)};_onContextMenu=e=>{this.enabled&&this.preventContextMenu&&e.preventDefault()};_startMouse(e,t){let n;switch(e.button){case 0:n=this.mouseButtons.left;break;case 1:n=this.mouseButtons.middle;break;case 2:n=this.mouseButtons.right;break;default:n=`none`}let r=e.ctrlKey||e.metaKey||e.shiftKey;switch(r&&n===`rotate`?n=`pan`:r&&n===`pan`&&(n=`rotate`),n){case`rotate`:if(!this.enableRotate)return;this._rotateStart.copyFrom(t),this._gesture=`rotate`;break;case`zoom`:if(!this.enableZoom)return;this._setZoomCursor(e.global),this._zoomStartY=t.y,this._gesture=`zoom`;break;case`pan`:if(!this.enablePan)return;this._panStart.copyFrom(t),this._gesture=`pan`;break;default:this._gesture=`none`;return}this.emit(`start`)}_moveMouse(e){switch(this._gesture){case`rotate`:if(!this.enableRotate)return;this._rotateEnd.copyFrom(e),this._rotateDelta.copyFrom(this._rotateEnd).subtract(this._rotateStart).multiplyScalar(this.rotateSpeed),this._rotateBy(this._rotateDelta.x,this._rotateDelta.y),this._rotateStart.copyFrom(this._rotateEnd);break;case`zoom`:{if(!this.enableZoom)return;let t=e.y-this._zoomStartY;t>0?this._scale/=this._zoomScale(t):t<0&&(this._scale*=this._zoomScale(t)),this._zoomStartY=e.y;break}case`pan`:if(!this.enablePan)return;this._panEnd.copyFrom(e),this._panDelta.copyFrom(this._panEnd).subtract(this._panStart).multiplyScalar(this.panSpeed),this._pan(this._panDelta.x,this._panDelta.y),this._panStart.copyFrom(this._panEnd);break;default:return}this.update()}_startTouch(e,t){this._trackPointer(e,t);let n=this._pointers.length;switch(n===1?this.touches.one:n===2?this.touches.two:`none`){case`rotate`:if(!this.enableRotate)return;this._touchCenter(e,t,this._rotateStart),this._gesture=`touch-rotate`;break;case`pan`:if(!this.enablePan)return;this._touchCenter(e,t,this._panStart),this._gesture=`touch-pan`;break;case`zoom-pan`:if(!this.enableZoom&&!this.enablePan)return;this.enableZoom&&(this._pinchStart=this._touchSpread(e,t)),this.enablePan&&this._touchCenter(e,t,this._panStart),this._gesture=`touch-zoom-pan`;break;case`zoom-rotate`:if(!this.enableZoom&&!this.enableRotate)return;this.enableZoom&&(this._pinchStart=this._touchSpread(e,t)),this.enableRotate&&this._touchCenter(e,t,this._rotateStart),this._gesture=`touch-zoom-rotate`;break;default:this._gesture=`none`;return}this.emit(`start`)}_moveTouch(e,t){switch(this._trackPointer(e,t),this._gesture){case`touch-rotate`:if(!this.enableRotate)return;this._touchRotate(e,t);break;case`touch-pan`:if(!this.enablePan)return;this._touchPan(e,t);break;case`touch-zoom-pan`:if(!this.enableZoom&&!this.enablePan)return;this.enableZoom&&this._touchPinch(e,t),this.enablePan&&this._touchPan(e,t);break;case`touch-zoom-rotate`:if(!this.enableZoom&&!this.enableRotate)return;this.enableZoom&&this._touchPinch(e,t),this.enableRotate&&this._touchRotate(e,t);break;default:this._gesture=`none`;return}this.update()}_touchRotate(e,t){this._touchCenter(e,t,this._rotateEnd),this._rotateDelta.copyFrom(this._rotateEnd).subtract(this._rotateStart).multiplyScalar(this.rotateSpeed),this._rotateBy(this._rotateDelta.x,this._rotateDelta.y),this._rotateStart.copyFrom(this._rotateEnd)}_touchPan(e,t){this._touchCenter(e,t,this._panEnd),this._panDelta.copyFrom(this._panEnd).subtract(this._panStart).multiplyScalar(this.panSpeed),this._pan(this._panDelta.x,this._panDelta.y),this._panStart.copyFrom(this._panEnd)}_touchPinch(e,t){let n=this._touchSpread(e,t);this._scale/=(n/this._pinchStart)**+this.zoomSpeed,this._pinchStart=n;let r=this._touchCenter(e,t,this._pinchCenter);this._setZoomCursor(this.view.toGlobal(r,r,!0))}},st=class e extends l{static defaultOptions={size:256};constructor(t){let{texture:n,size:r,...i}={...e.defaultOptions,...b(t)},a=new c({attributes:{aPosition:[0,0,r,0,r,r,0,r],aUV:[0,0,1,0,1,1,0,1]},indexBuffer:[0,1,2,0,2,3]}),o=m.from({gl:{vertex:`#version 300 es
        in vec2 aPosition;
        in vec2 aUV;
        uniform mat3 uProjectionMatrix;
        uniform mat3 uWorldTransformMatrix;
        uniform mat3 uTransformMatrix;
        out vec2 vUV;
        void main() {
            mat3 mvp = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix;
            gl_Position = vec4((mvp * vec3(aPosition, 1.0)).xy, 0.0, 1.0);
            vUV = aUV;
        }
        `,fragment:`#version 300 es
        precision highp float;
        in vec2 vUV;
        uniform highp sampler2DArray uTexture;
        out vec4 fragColor;
        void main() {
            vec2 uv = vUV * 2.0;
            
            float layer = 0.0;

            if (vUV.x > 0.5) {
                uv.x -= 1.0;
                layer += 1.0;
            }

            if (vUV.y > 0.5) {
                uv.y -= 1.0;
                layer += 2.0;
            }

            float depth = texture(uTexture, vec3(uv, layer)).r;
            fragColor = vec4(vec3(depth), 1.0);
        }
        `},gpu:{vertex:{entryPoint:`mainVertex`,source:`
                        struct GlobalUniforms {
                            uProjectionMatrix : mat3x3<f32>,
                            uWorldTransformMatrix : mat3x3<f32>,
                            uWorldColorAlpha : vec4<f32>,
                            uResolution : vec2<f32>,
                        }

                        struct LocalUniforms {
                            uTransformMatrix : mat3x3<f32>,
                            uColor : vec4<f32>,
                            uRound : f32,
                        }

                        @group(0) @binding(0) var<uniform> globalUniforms : GlobalUniforms;
                        @group(1) @binding(0) var<uniform> localUniforms : LocalUniforms;

                        struct VertexInput {
                            @location(0) aPosition : vec2<f32>,
                            @location(1) aUV : vec2<f32>,
                        };

                        struct VertexOutput {
                            @builtin(position) position : vec4<f32>,
                            @location(0) vUV : vec2<f32>,
                        };

                        @vertex
                        fn mainVertex(input : VertexInput) -> VertexOutput {
                            var output : VertexOutput;
                            let mvp = globalUniforms.uProjectionMatrix * globalUniforms.uWorldTransformMatrix * localUniforms.uTransformMatrix;
                            output.position = vec4<f32>((mvp * vec3<f32>(input.aPosition, 1.0)).xy, 0.0, 1.0);
                            output.vUV = input.aUV;
                            return output;
                        }
                    `},fragment:{entryPoint:`mainFragment`,source:`
                        @group(2) @binding(0) var uTexture : texture_depth_2d_array;
                        @group(2) @binding(1) var uSampler : sampler;

                        @fragment
                        fn mainFragment(@location(0) vUV : vec2<f32>) -> @location(0) vec4<f32> {
                            var uv = vUV * 2.0;
                            var layer = 0;

                            if (vUV.x > 0.5) {
                                uv.x -= 1.0;
                                layer += 1;
                            }

                            if (vUV.y > 0.5) {
                                uv.y -= 1.0;
                                layer += 2;
                            }

                            let depth = textureSample(uTexture, uSampler, uv, layer);
                            return vec4<f32>(vec3<f32>(depth), 1.0);
                        }
                    `}},resources:{uTexture:n.source,uSampler:n.source.style}});super({...i,texture:n,geometry:a,shader:o});let s=this.shader?.gpuProgram;s&&(s.gpuLayout[2][1].sampler.type=`non-filtering`),this.shader.resources.uTexture=n.source,this.shader.resources.uSampler=n.source.style}unload(){if(this.destroyed)return;super.unload();let{geometry:e}=this;for(let t of e.buffers)t.unload();e.unload()}destroy(e){if(this.destroyed)return;let{geometry:t,shader:n}=this;super.destroy(e),t.destroy(!0),n?.destroy()}};const ct=-Math.PI/5,lt=Math.PI/7,ut={r:105,g:151,b:181},dt={x:-.33,y:.58,z:.74};var ft=class e{static defaultOptions={size:64};_size=0;_cache=/* @__PURE__ */ new Map;constructor(t={}){let{size:n}={...e.defaultOptions,...b(t)};this._size=Math.max(1,Math.floor(n))}getThumbnail(e){let t=this._cache.get(e.uid);if(t)return t;let n=this._generate(e);return this._cache.set(e.uid,n),n}getThumbnailById(e){return this._cache.get(e)}prune(e){for(let t of this._cache.keys())e.has(t)||this._cache.delete(t)}clear(){this._cache.clear()}_generate(e){if(e.dynamic)return z(e.uid,`dynamic`);if(e.topology!==`triangle-list`)return z(e.uid,`unsupported-topology`);let t=e.attributes.aPosition;if(!t)return z(e.uid,`missing-positions`);if(t.format!==`float32x3`)return z(e.uid,`unsupported-position-format`);let n=t.buffer.data;if(!ArrayBuffer.isView(n))return z(e.uid,`invalid-positions`);let r=e.indexBuffer?.data;if(!r)return z(e.uid,`missing-indices`);if(!(r instanceof Uint16Array)&&!(r instanceof Uint32Array))return z(e.uid,`unsupported-index-buffer`);let i=Math.floor(r.length/3);if(e.vertexCount===0||i===0)return z(e.uid,`empty`);if(i>2e4)return z(e.uid,`too-many-triangles`);let a=pt(n,e.vertexCount,t.stride,t.offset);if(!a)return z(e.uid,`invalid-positions`);let s=mt(a);if(!s)return z(e.uid,`invalid-positions`);let c=ht(s.positions,r,s.scale,this._size);if(c.length===0)return z(e.uid,`empty`);c.sort((e,t)=>e.depth-t.depth);let l=o.get().createCanvas(this._size,this._size),u=l.getContext(`2d`);if(!u)return z(e.uid,`empty`);for(let e=0;e<c.length;e++){let t=c[e];u.beginPath(),u.moveTo(t.ax,t.ay),u.lineTo(t.bx,t.by),u.lineTo(t.cx,t.cy),u.closePath(),u.fillStyle=gt(t.brightness),u.fill()}return{status:`ready`,geometryId:e.uid,canvas:l}}};function z(e,t){return{status:`unsupported`,geometryId:e,reason:t}}function pt(e,t,n,r){let i=n??12,a=r??0,o=a+(t-1)*i+12;if(i<12||a<0||o>e.byteLength)return null;let s=new DataView(e.buffer,e.byteOffset,e.byteLength),c=new Float32Array(t*3);for(let e=0;e<t;e++){let t=a+e*i,n=e*3,r=s.getFloat32(t,!0),o=s.getFloat32(t+4,!0),l=s.getFloat32(t+8,!0);if(!Number.isFinite(r)||!Number.isFinite(o)||!Number.isFinite(l))return null;c[n]=r,c[n+1]=o,c[n+2]=l}return c}function mt(e){let t=1/0,n=1/0,r=1/0,i=-1/0,a=-1/0,o=-1/0;for(let s=0;s<e.length;s+=3)t=Math.min(t,e[s]),n=Math.min(n,e[s+1]),r=Math.min(r,e[s+2]),i=Math.max(i,e[s]),a=Math.max(a,e[s+1]),o=Math.max(o,e[s+2]);if(!Number.isFinite(t)||i===t&&a===n&&o===r)return null;let s=(t+i)*.5,c=(n+a)*.5,l=(r+o)*.5,u=Math.sin(ct),d=Math.cos(ct),f=Math.sin(lt),p=Math.cos(lt),m=new Float32Array(e.length),h=1/0,g=1/0,_=-1/0,v=-1/0;for(let t=0;t<e.length;t+=3){let n=e[t]-s,r=e[t+1]-c,i=e[t+2]-l,a=n*d-i*u,o=n*u+i*d,y=r*p-o*f,b=r*f+o*p;m[t]=a,m[t+1]=y,m[t+2]=b,h=Math.min(h,a),g=Math.min(g,y),_=Math.max(_,a),v=Math.max(v,y)}let y=Math.max(_-h,v-g);if(!Number.isFinite(y)||y<=0)return null;let b=(h+_)*.5,x=(g+v)*.5;for(let e=0;e<m.length;e+=3)m[e]-=b,m[e+1]-=x;return{positions:m,scale:54/y}}function ht(e,t,n,r){let i=r/64*n,a=r*.5,o=[];for(let n=0;n+2<t.length;n+=3){let r=t[n]*3,s=t[n+1]*3,c=t[n+2]*3;if(r+2>=e.length||s+2>=e.length||c+2>=e.length)continue;let l=e[s]-e[r],u=e[s+1]-e[r+1],d=e[s+2]-e[r+2],f=e[c]-e[r],p=e[c+1]-e[r+1],m=e[c+2]-e[r+2],h=u*m-d*p,g=d*f-l*m,_=l*p-u*f,v=Math.hypot(h,g,_);if(v===0||_<=0)continue;let y=Math.max(0,(h*dt.x+g*dt.y+_*dt.z)/v);o.push({ax:a+e[r]*i,ay:a-e[r+1]*i,bx:a+e[s]*i,by:a-e[s+1]*i,cx:a+e[c]*i,cy:a-e[c+1]*i,depth:(e[r+2]+e[s+2]+e[c+2])/3,brightness:.45+y*.55})}return o}function gt(e){return`rgb(${Math.round(ut.r*e)}, ${Math.round(ut.g*e)}, ${Math.round(ut.b*e)})`}const _t=2;var vt=class e{static defaultOptions={maxFrames:3600};_maxFrames=0;_frames=[];_active=!1;_startedAt=0;_stoppedAt=0;_stopReason=null;constructor(t={}){let n=e.defaultOptions.maxFrames,{maxFrames:r}={...e.defaultOptions,...b(t)};this._maxFrames=Math.max(1,Math.floor(Number.isFinite(r)?r:n))}get active(){return this._active}get frames(){return this._frames}get maxFrames(){return this._maxFrames}start(e=performance.now()){this._frames.length=0,this._active=!0,this._startedAt=e,this._stoppedAt=e,this._stopReason=null}record(e,t=performance.now()){if(!this._active)return`inactive`;let n=yt(e);return this._frames.push({index:this._frames.length,elapsedMs:Math.max(0,t-this._startedAt),drawRebuiltBatchPassCount:n.drawRebuilt,dynamicDrawBatchPassCount:n.dynamicDraw,bundleRecordedBatchPassCount:n.bundleRecorded,bundleInvalidatedBatchPassCount:n.bundleInvalidated,firstCaptureBatchPassCount:n.firstCapture,snapshot:e}),this._stoppedAt=t,this._frames.length<this._maxFrames?`recorded`:(this.stop(t,`frame-limit`),`frame-limit`)}stop(e=performance.now(),t=`manual`){this._active&&(this._active=!1,this._stoppedAt=e,this._stopReason=t)}toJSON(){return{version:2,frameCount:this._frames.length,durationMs:Math.max(0,this._stoppedAt-this._startedAt),stopReason:this._stopReason,frames:this._frames.slice()}}};function yt(e){let t=0,n=0,r=0,i=0,a=0;for(let o of e.batches)for(let e of o.passes)e.drawBuild.status===`rebuilt`?r++:e.drawBuild.status===`dynamic`?i++:e.drawBuild.status===`first-capture`&&a++,e.bundle.status===`recorded`?n++:e.bundle.status===`invalidated`&&t++;return{bundleInvalidated:t,bundleRecorded:n,drawRebuilt:r,dynamicDraw:i,firstCapture:a}}const bt=5;function xt(e){let t=e,n=/* @__PURE__ */ new Map;for(let e=0;e<t._activePasses.length;e++)n.set(t._activePasses[e],e);let r=Object.create(null),i=Object.create(null);for(let e=0;e<t._acquireAt.length;e++){let n=t._acquireAt[e];for(let t=0;t<n.length;t++)r[n[t]]=e}for(let e=0;e<t._releaseAt.length;e++){let n=t._releaseAt[e];for(let t=0;t<n.length;t++)i[n[t]]=e}let a=/* @__PURE__ */ new Map;for(let e=0;e<t._passes.length;e++)a.set(t._passes[e],e);return{passes:t._passes.map(r=>{let i=n.get(r)??null;return{name:r.pass.name,description:r.pass.description??null,sceneWorkload:St(r.pass),active:i!==null,passIdx:i,isAnchored:r.isAnchored,finishedColors:r.finishedColors.map(e=>e._id),dependsOn:r.dependsOn.map(e=>a.get(e)),accesses:r.record.accesses.map(n=>({mode:n.mode,handleId:n.handle._id,handleKind:n.handle._kind,slot:n.binding?.slot,globalGroup:n.binding?n.binding.group===e.globalTextureBindings.opaqueColor.group:void 0,effectiveLoadOp:n.mode===`write_attachment`&&i!==null?t._effectiveLoadOp(n,i):null})),acquires:i===null?[]:t._acquireAt[i].slice(),releases:i===null?[]:t._releaseAt[i].slice()}}),resources:t._resources.map((t,n)=>({id:n,kind:t.kind,type:t.type,isDefaultColor:n===e.defaultColor._id,isDefaultDepth:n===e.defaultDepth._id,firstUse:r[n]??null,lastUse:i[n]??null}))}}function St(e){return Lt(e)?`shaded`:e.bit===N.SHADOW?`shadow`:null}function Ct(e,t,n,r){let i=xt(e._graph),a=new Set(i.passes.filter(e=>e.active&&e.sceneWorkload!==null).map(e=>e.name)),o=/* @__PURE__ */ new Map,s=/* @__PURE__ */ new Map,c=/* @__PURE__ */ new Map,l=/* @__PURE__ */ new Map,u=/* @__PURE__ */ new Map,d=[],f=/* @__PURE__ */ new Map,p=e._graph.passes;for(let e=0;e<p.length;e++){let t=p[e];t.bit!==void 0&&a.has(t.name)&&f.set(t.bit,t)}let m=e._meshPipe.batches;for(let n=0;n<m.length;n++){let i=m[n],a=/* @__PURE__ */ new Set,p=/* @__PURE__ */ new Set,h=/* @__PURE__ */ new Set,g=/* @__PURE__ */ new Set,_=[],v=0,y=0,b=0,x=0;for(let[n,d]of f){let f=i.drawLists[n];if(!f||f.view.count===0)continue;let m=wt(i,d,f,t,e);_.push(m.snapshot),u.set(m.state.key,m.state),v+=m.snapshot.renderableCount,y+=m.snapshot.drawCallCount,b+=m.snapshot.sourceInstanceCount,x=Kt(x,m.snapshot.drawnInstanceCount);for(let e=0;e<m.state.meshIds.length;e++){let t=f.view.items[f.view.renderableIndices[e]];jt(t,o,s,c,l,r),a.add(t.uid),p.add(t.geometry.uid),h.add(t.material.uid);for(let e=0;e<t.material._textures.length;e++)g.add(zt(t.material._textures[e]))}}d.push({id:i.uid,label:n===0?`scene`:i.renderData.label||`batch ${n}`,slotCount:i.items.length,meshCount:a.size,submittedMeshCount:v,geometryCount:p.size,materialCount:h.size,textureCount:g.size,drawCallCount:y,sourceInstanceCount:b,drawnInstanceCount:x,passes:_})}let h=d.reduce((e,t)=>(e.meshCount+=t.meshCount,e.submittedMeshCount+=t.submittedMeshCount,e.drawCallCount+=t.drawCallCount,e.sourceInstanceCount+=t.sourceInstanceCount,e.drawnInstanceCount=Kt(e.drawnInstanceCount,t.drawnInstanceCount),e),{batchCount:d.length,meshCount:0,submittedMeshCount:0,geometryCount:0,materialCount:0,textureCount:0,drawCallCount:0,sourceInstanceCount:0,drawnInstanceCount:0});h.geometryCount=s.size,h.materialCount=c.size,h.textureCount=l.size;let g=e._pipes;for(let e=0;e<g.length;e++)h.drawCallCount+=g[e].drawCallCount?.()??0;return{snapshot:{version:5,captureId:n,graph:i,summary:h,batches:d,meshes:[...o.values()],geometries:[...s.values()],materials:[...c.values()],textures:[...l.values()]},states:u}}function wt(e,t,n,r,i){let a=t.bit,o=`${e.uid}:${a}`,s=/* @__PURE__ */ new Map;for(let e=0;e<n.view.count;e++){let t=n.view.items[n.view.renderableIndices[e]];s.set(t.uid,Nt(t,t._passCache[a]))}let c=Ot(n),l=c.flatMap(e=>e?[e.uid]:[]),u=n.commandList.bodyCount,d=u<n.commandList.count?n.drawData.drawCalls[u*5+4]:c.length,f=c.slice(d).flatMap(e=>e?[e.uid]:[]),m=t.pipe.renderer.type===p.WEBGPU,h=m?i._meshPipe.adaptor:null,g=Lt(t),_=(g&&h?.cullResultFor(g.passUid,e))??(h&&a===N.SHADOW?Tt(h,i.lights,e):void 0),v=_?_.indirectDrawData.drawCalls:n.drawData.drawCalls,y=null,b=null,x=null;m&&a===N.SHADOW?(y=h&&Et(h,i.lights,e,n,!0),b=h&&Et(h,i.lights,e,n,!1),x=h&&Dt(h,i.lights,e)):m&&g?.cacheable&&(y=_?.lastBundleDirtyId??-1,b=y,_?.direct&&(x=_.lastBundleCountsDirtyId));let S=y!==null,C={key:o,commandListDirtyId:n.commandList.dirtyId,rangesDirtyId:n.rangesDirtyId,bufferVersion:e.storeBuffer.bufferVersion,alwaysRebuild:Rt(g),usesBundle:S,bundleDirtyId:S?n.gpuData.bundleDirtyId:null,lastBundleDirtyId:y,lastBundleCountsDirtyId:x,scheduledBundleDirtyId:b,pendingBundleCause:null,meshIds:l,tailMeshIds:f,meshes:s},w=r.get(o),ee=Ft(w,C),te=It(w,C,ee),T=Le(e,m&&g?.sort!==`distance`&&!_?.direct),E=null;T===`gpu`&&g?E=At(n,e,c,i.camera.cullFrustum.planesData):T===`off`&&m&&(E=At(n,e,c,null));let D=kt(n,c,v,E,T===`gpu`),O=0,k=0;for(let e=0;e<D.length;e++)O+=D[e].sourceInstanceCount,k=Kt(k,D[e].drawnInstanceCount);return{snapshot:{name:t.name,bit:a,renderableCount:n.view.count,drawCallCount:D.length,sourceInstanceCount:O,drawnInstanceCount:k,drawBuild:ee,bundle:te,draws:D},state:C}}function Tt(e,t,n){let r;for(let i=0;i<t.length;i++){let a=t[i];if(!be(a))continue;let o=a._gpuShadowData.cascades,s=ye(a);for(let t=0;t<s;t++){let i=o?.[t];i?.needsRender&&(r=e.cullResultFor(i.uid,n))}}return r}function Et(e,t,n,r,i){let a=r.commandList.dirtyId,o=null;for(let r=0;r<t.length;r++){let s=t[r];if(!be(s))continue;let c=s._gpuShadowData.cascades,l=ye(s);for(let t=0;t<l;t++){let r=c?.[t],l=r&&e.cullResultFor(r.uid,n);if(!l||!i&&!r.needsRender&&Ue(s.shadow.update,t)===0)continue;let u=l.lastCommandListDirtyId===a?l.lastBundleDirtyId:-1;(o===null||u<o)&&(o=u)}}return o}function Dt(e,t,n){let r=null;for(let i=0;i<t.length;i++){let a=t[i],o=a._gpuShadowData?.cascades;if(!o)continue;let s=ye(a);for(let t=0;t<s;t++){let i=o[t],a=i&&e.cullResultFor(i.uid,n);a?.direct&&(r=(r??0)+a.lastBundleCountsDirtyId)}}return r}function Ot(e){let t=e.view,n=/* @__PURE__ */ new Map;for(let e=0;e<t.count;e++){let r=t.items[t.renderableIndices[e]];n.set(r._storeIndex,r)}let r=e.records,i=[];for(let e=0;e<t.count;e++)i.push(n.get(r[e])??null);return i}function kt(e,t,n,r,i){let a=[],o=e.commandList.commands,s=e.commandList.count;for(let c=0;c<s;c++){let l=c*5,u=n[l+4],d=c+1<s?n[(c+1)*5+4]:e.view.count,f=Math.max(0,d-u),p=t.slice(u,u+f).flatMap(e=>e?[e]:[]),m=Wt(p.map(e=>e.geometry.uid)),h=Wt(p.map(e=>e.material.uid)),g=Wt(p.flatMap(e=>e.material._textures.map(e=>zt(e)))),_=n[l],v=r?r[c]:i?null:n[l+1],y=`exact`;i&&(y=r?`cpu-mirror`:`gpu-readback-required`);let b=String(o[c].topology),x=Ut(_,b);a.push({index:c,sourceMeshIds:p.map(e=>e.uid),geometryIds:m,materialIds:h,textureIds:g,renderGeometryId:Bt(o[c].geometry),topology:b,batchKey:o[c].batchKey,form:o[c].merged?`merged`:o[c].batchBindGroup?`direct`:`no-material`,indexCount:_,firstIndex:n[l+2],baseVertex:n[l+3],firstInstance:u,sourceInstanceCount:f,drawnInstanceCount:v,drawnInstanceCountStatus:y,sourceTriangleCount:x===null?null:x*f,drawnTriangleCount:x===null||v===null?null:x*v})}return a}function At(e,t,n,r){let i=e.commandList.count,a=new Uint32Array(i),o=e.drawData.drawCalls,s=e.gpuData.instanceBuffer.data,c=t.storeBuffer.u32Data,l=t.storeBuffer.stride,u=r&&Be(r,t.storeBuffer.data);for(let t=0;t<i;t++){let r=o[t*5+4],d=t+1<i?o[(t+1)*5+4]:e.view.count,f=0;for(let e=r;e<d;e++){if(c[s[e]*l+re]===0)continue;if(!u){f++;continue}let t=n[e];if(!t)continue;let r=t.boundingSphere,i=r.radius,a=!0;if(i>=0){let e=r.center;for(let t=0;t<24;t+=4)if(u[t]*e.x+u[t+1]*e.y+u[t+2]*e.z+u[t+3]<-i){a=!1;break}}a&&f++}a[t]=f}return a}function jt(e,t,n,r,i,a){if(t.has(e.uid)||t.set(e.uid,{id:e.uid,label:Vt(e),type:Ht(e),geometryId:e.geometry.uid,materialId:e.material.uid,visible:e._worldVisible!==0}),n.has(e.geometry.uid)||(a?.(e.geometry),n.set(e.geometry.uid,{id:e.geometry.uid,type:Ht(e.geometry),vertexCount:e.geometry.vertexCount,indexCount:e.geometry.indexBuffer?.data.length??0,topology:String(e.geometry.topology),dynamic:e.geometry.dynamic})),!r.has(e.material.uid)){let t=/* @__PURE__ */ new Map;for(let n in e.material._slotByName)t.set(e.material._slotByName[n],n);r.set(e.material.uid,{id:e.material.uid,type:Ht(e.material),textures:e.material._textures.map((e,n)=>(Mt(e,i),{slot:n,name:t.get(n)??null,textureId:zt(e)}))})}}function Mt(e,t){let n=zt(e);if(t.has(n))return;let r=e.source;t.set(n,{id:n,sourceId:r.uid,label:Vt(e)??r.label??null,width:r.width??0,height:r.height??0,format:r.format??null,mipLevelCount:r.mipLevelCount??1})}function Nt(e,t){return{geometryId:e.geometry.uid,materialId:e.material.uid,textureSourceIds:e.material._textures.map(e=>e.source.uid),shader:t.shader,batchKey:t.batchKey}}function Pt(e,t,n){let r=new Set(t.meshIds),i=new Set(n.meshIds),a=n.meshIds.filter(e=>!r.has(e)),o=t.meshIds.filter(e=>!i.has(e));a.length>0&&e.push({code:`mesh-added`,meshIds:a}),o.length>0&&e.push({code:`mesh-removed`,meshIds:o})}function Ft(e,t){if(t.alwaysRebuild)return{status:`dynamic`,commandListDirtyId:t.commandListDirtyId,causes:[]};if(!e)return{status:`first-capture`,commandListDirtyId:t.commandListDirtyId,causes:[{code:`first-capture`}]};if(e.commandListDirtyId===t.commandListDirtyId){if(e.rangesDirtyId===t.rangesDirtyId)return{status:`reused`,commandListDirtyId:t.commandListDirtyId,causes:[]};let n=[];return Pt(n,e,t),t.tailMeshIds.length>0&&n.push({code:`tail`,meshIds:t.tailMeshIds}),{status:`repacked`,commandListDirtyId:t.commandListDirtyId,causes:n}}let n=[];e.bufferVersion!==t.bufferVersion&&n.push({code:`batch-buffer-grew`,previous:e.bufferVersion,current:t.bufferVersion}),Pt(n,e,t);let r=[],i=[],a=[],o=[],s=[];for(let[n,c]of t.meshes){let t=e.meshes.get(n);t&&(t.geometryId!==c.geometryId&&r.push(n),t.materialId!==c.materialId&&i.push(n),Gt(t.textureSourceIds,c.textureSourceIds)||a.push(n),t.shader!==c.shader&&o.push(n),t.batchKey!==c.batchKey&&s.push(n))}return r.length>0&&n.push({code:`geometry-changed`,meshIds:r}),i.length>0&&n.push({code:`material-changed`,meshIds:i}),a.length>0&&n.push({code:`texture-changed`,meshIds:a}),o.length>0&&n.push({code:`shader-changed`,meshIds:o}),s.length>0&&n.push({code:`pipeline-changed`,meshIds:s}),n.length===0&&!Gt(e.meshIds,t.meshIds)&&n.push({code:`order-changed`}),n.length===0&&n.push({code:`unknown`}),{status:`rebuilt`,commandListDirtyId:t.commandListDirtyId,causes:n}}function It(e,t,n){if(!t.usesBundle)return{status:`not-used`,bundleDirtyId:null,lastBundleDirtyId:null,causes:[]};let r={bundleDirtyId:t.bundleDirtyId,lastBundleDirtyId:t.lastBundleDirtyId};if(!e?.usesBundle)return{...r,status:`first-capture`,causes:[{code:`first-capture`}]};let i=n.status===`rebuilt`?`draws-rebuilt`:e.pendingBundleCause??`bundle-only-change`;t.bundleDirtyId!==t.lastBundleDirtyId&&(t.pendingBundleCause=i);let a=t.scheduledBundleDirtyId;return a===null?{...r,status:`reused`,causes:[]}:t.bundleDirtyId===a?n.status===`rebuilt`||e.scheduledBundleDirtyId!==null&&a!==e.scheduledBundleDirtyId||t.lastBundleDirtyId>e.lastBundleDirtyId?{...r,status:`recorded`,causes:[{code:i}]}:t.lastBundleCountsDirtyId!==null&&t.lastBundleCountsDirtyId!==e.lastBundleCountsDirtyId?{...r,status:`recorded`,causes:[{code:`counts-changed`}]}:{...r,status:`reused`,causes:[]}:{...r,status:`invalidated`,causes:[{code:i}]}}function Lt(e){let t=e._drawOptions;return t?.mode===O.SHADED?t:void 0}function Rt(e){return e!==void 0&&e.sort===`key`&&!e.cacheable}function zt(e){return e.uid??e.source.uid}function Bt(e){return e?e.uid??null:null}function Vt(e){let t=e.label;return typeof t==`string`&&t.length>0?t:null}function Ht(e){return e.constructor?.name||`Object`}function Ut(e,t){return t===`triangle-list`?Math.floor(e/3):t===`triangle-strip`?Math.max(0,e-2):null}function Wt(e){return[...new Set(e)]}function Gt(e,t){if(e.length!==t.length)return!1;for(let n=0;n<e.length;n++)if(e[n]!==t[n])return!1;return!0}function Kt(e,t){return e===null||t===null?null:e+t}var qt=class{_getView;_previous=/* @__PURE__ */ new Map;_captureId=0;constructor(e){let{view:t}=e;this._getView=typeof t==`function`?t:()=>t}capture(e){let t=this._getView();if(!t?._graph)return null;let n=Ct(t,this._previous,++this._captureId,e);return this._previous=n.states,n.snapshot}reset(){this._previous.clear(),this._captureId=0}};const Jt={active:`active`,dynamic:`draws dynamic`,"first-capture":`baseline`,"no-draws":`no draws`,rebuilt:`draws rebuilt`,repacked:`draws repacked`,reused:`draws reused`,skipped:`skipped`},Yt={"first-capture":`bundle baseline`,invalidated:`bundle pending`,"not-used":`no bundle`,recorded:`bundle recorded`,reused:`bundle reused`},Xt={"bundle-only-change":`Draw data was reused; bundle-only GPU state changed.`,"counts-changed":`A visibility or culling change moved the instance counts baked into the direct draws.`,"draws-rebuilt":`The draw rebuild required a fresh bundle recording.`,"first-capture":`Baseline captured; prior bundle activity is unknown.`};var Zt=class e{static defaultOptions={autoUpdate:!0};_getView;_container;_style=document.createElement(`style`);_debugger;_geometryThumbnails=new ft;_captureGeometry=e=>{this._geometryThumbnails.getThumbnail(e)};_recording;_snapshot=null;_collapsed=!1;_reviewView=`workload`;_selectedPass=null;_selectedBatch=null;_selectedDraw=null;_selectedFrame=null;_copyStatus=``;_autoUpdate=!1;_renderer=null;_hooked=!1;_destroyed=!1;_postrenderListener={postrender:e=>{e.target===this._renderer.view.renderTarget&&this.refresh()}};constructor(t){let{view:n,parent:r,maxRecordedFrames:i,autoUpdate:a,renderer:o}={...e.defaultOptions,...b(t)};this._getView=typeof n==`function`?n:()=>n,this._debugger=new qt({view:this._getView}),this._recording=new vt({maxFrames:i}),this._container=document.createElement(`div`),this._style.textContent=`
.p3d-debug__toolbar{display:flex;align-items:center;gap:5px;margin-bottom:8px}
.p3d-debug__title{color:#9fd9ff;font-weight:700;flex:1;white-space:nowrap}
.p3d-debug__button{font:inherit;color:#dceeff;background:#263747;border:1px solid #46647d;border-radius:4px;padding:2px 7px;cursor:pointer}
.p3d-debug__button:hover{background:#30485c}.p3d-debug__button--active{color:#17191d;background:#9fd9ff;border-color:#9fd9ff}.p3d-debug__button--active:disabled{opacity:1;cursor:default}
.p3d-debug__button--recording{color:#fff;background:#8e2d3b;border-color:#e45d70}.p3d-debug__button--recording:hover{background:#a63849}
.p3d-debug__button:disabled{opacity:.35;cursor:default}
.p3d-debug__tabs{display:flex;gap:4px;flex:0 0 auto;margin-bottom:8px}.p3d-debug__tab{min-width:100px;text-align:center}
.p3d-debug__summary{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:4px;margin-bottom:8px}
.p3d-debug__metric{background:rgba(255,255,255,.055);border-radius:4px;padding:5px 6px;min-width:0}
.p3d-debug__metric-value{display:block;color:#fff;font-size:12px;font-weight:700;overflow:hidden;text-overflow:ellipsis}
.p3d-debug__metric-label{display:block;color:#8796a3;font-size:8px;text-transform:uppercase;letter-spacing:.05em}
.p3d-debug__row{display:flex;align-items:center;gap:6px}.p3d-debug__row--spread{justify-content:space-between}
.p3d-debug__pass-name{font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.p3d-debug__status{font-size:8px;font-weight:700;text-transform:uppercase;padding:1px 4px;border-radius:3px;white-space:nowrap}
.p3d-debug__status-group{display:flex;flex-wrap:wrap;justify-content:flex-end;gap:3px}
.p3d-debug__status--rebuilt{color:#251a05;background:#ffbf5b}.p3d-debug__status--repacked{color:#0d2514;background:#b5e48c}.p3d-debug__status--reused{color:#0d2514;background:#7ad27a}
.p3d-debug__status--dynamic{color:#c9bfd9;background:#3a3344}.p3d-debug__status--first-capture{color:#102434;background:#9fd9ff}.p3d-debug__status--active{color:#0d2514;background:#7ad27a}.p3d-debug__status--no-draws{color:#aaa;background:#444}.p3d-debug__status--skipped{color:#788691;background:#2b3035}
.p3d-debug__status--bundle-recorded{color:#21142f;background:#c79aff}.p3d-debug__status--bundle-reused{color:#a9b3bd;background:#343b43}.p3d-debug__status--bundle-invalidated{color:#30131e;background:#ff91b5}.p3d-debug__status--bundle-first-capture{color:#102434;background:#9fd9ff}.p3d-debug__status--bundle-not-used{color:#788691;background:#2b3035}
.p3d-debug__subtle{color:#8796a3;font-size:9px}
.p3d-debug__access{font-size:9px;margin-top:1px}
.p3d-debug__timeline{flex:0 0 auto;background:rgba(255,255,255,.035);border:1px solid rgba(255,255,255,.08);border-radius:5px;padding:6px 8px;margin-bottom:8px}
.p3d-debug__timeline-head{display:flex;align-items:center;gap:6px}.p3d-debug__timeline-label{flex:1;text-align:center;color:#dceeff}
.p3d-debug__timeline-range{display:block;width:100%;margin:5px 0 2px;accent-color:#9fd9ff;cursor:ew-resize}
.p3d-debug__timeline-range:disabled{cursor:default;opacity:.7}.p3d-debug__timeline-markers{position:relative;height:4px;background:#303943;border-radius:2px;margin:0 2px}
.p3d-debug__timeline-marker{position:absolute;top:0;width:2px;height:4px;background:#ffbf5b}.p3d-debug__timeline-marker--bundle{background:#c79aff}.p3d-debug__timeline-marker--first{background:#9fd9ff}
.p3d-debug__recording-dot{display:inline-block;width:7px;height:7px;border-radius:50%;background:#e45d70;box-shadow:0 0 7px #e45d70;margin-right:5px}
.p3d-debug__workspace{display:grid;grid-template-columns:210px minmax(390px,1.2fr) minmax(330px,1fr);gap:8px;flex:1;min-height:0}
.p3d-debug__panel{background:rgba(255,255,255,.035);border:1px solid rgba(255,255,255,.08);border-radius:5px;overflow:auto;min-height:0}
.p3d-debug__panel-title{position:sticky;top:0;z-index:1;background:#181a20;color:#9fd9ff;font-weight:700;padding:7px 8px;border-bottom:1px solid rgba(255,255,255,.09)}
.p3d-debug__pass-button{display:block;width:100%;font:inherit;text-align:left;color:#ddd;background:transparent;border:0;border-bottom:1px solid rgba(255,255,255,.055);padding:7px 8px;cursor:pointer}
.p3d-debug__pass-button:hover{background:rgba(255,255,255,.06)}.p3d-debug__pass-button--selected{background:rgba(80,160,220,.18);box-shadow:inset 2px 0 #9fd9ff}
.p3d-debug__pass-button--inactive{opacity:.4}.p3d-debug__pass-stats{display:block;color:#8796a3;font-size:9px;margin-top:2px}
.p3d-debug__pass-description{display:block;color:#aebbc6;font-size:9px;line-height:1.3;margin-top:4px}.p3d-debug__pass-button .p3d-debug__pass-description{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.p3d-debug__batch-head,.p3d-debug__batch-row{display:grid;grid-template-columns:minmax(76px,1.4fr) 76px 76px 48px 44px 40px 40px 40px 58px;gap:4px;align-items:center;padding:6px 8px}
.p3d-debug__batch-head{position:sticky;top:32px;z-index:1;color:#8796a3;background:#181a20;font-size:8px;text-transform:uppercase;border-bottom:1px solid rgba(255,255,255,.09)}
.p3d-debug__batch-row{color:#ddd;border:0;border-bottom:1px solid rgba(255,255,255,.055);background:transparent;font:inherit;text-align:left;width:100%;cursor:pointer}
.p3d-debug__batch-row:hover{background:rgba(255,255,255,.055)}.p3d-debug__batch-row--selected{background:rgba(80,160,220,.15)}
.p3d-debug__cell-number{text-align:right;color:#dfefff}.p3d-debug__section{padding:8px;border-bottom:1px solid rgba(255,255,255,.08)}
.p3d-debug__section-title{color:#9fd9ff;font-weight:700;margin-bottom:5px}.p3d-debug__facts{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:4px}
.p3d-debug__cause{padding:4px 6px;margin:3px 0;border-left:2px solid #ffbf5b;background:rgba(255,191,91,.08);color:#f2d49c}
.p3d-debug__cause--bundle{border-left-color:#c79aff;background:rgba(199,154,255,.08);color:#dcc7f7}
.p3d-debug__draw-row{display:grid;grid-template-columns:28px 78px 82px 45px 45px 1fr;gap:4px;align-items:center;width:100%;font:inherit;color:#ddd;background:transparent;border:0;border-bottom:1px solid rgba(255,255,255,.055);padding:5px 2px;cursor:pointer;text-align:left}
.p3d-debug__draw-row:hover{background:rgba(255,255,255,.055)}.p3d-debug__draw-row--selected{background:rgba(80,160,220,.15)}
.p3d-debug__count-source{color:#8796a3}.p3d-debug__count-arrow{color:#66737f;padding:0 3px}.p3d-debug__count-drawn{color:#dfefff}
.p3d-debug__draw-details{padding:8px 8px 10px 12px;background:rgba(80,160,220,.055);border-left:2px solid #6fb5e3;border-bottom:1px solid rgba(255,255,255,.08)}
.p3d-debug__geometry-cell{display:flex;align-items:center;gap:3px;min-height:24px}.p3d-debug__geometry-mini{display:flex;align-items:center;justify-content:center;width:24px;height:24px;flex:0 0 24px;background:#141820;border:1px solid rgba(255,255,255,.08);border-radius:3px;overflow:hidden}.p3d-debug__geometry-mini canvas{display:block;width:24px;height:24px}.p3d-debug__geometry-more{color:#8796a3;font-size:9px}
.p3d-debug__resource{padding:4px 0;border-bottom:1px solid rgba(255,255,255,.045)}.p3d-debug__resource:last-child{border-bottom:0}
.p3d-debug__geometry-card{display:flex;align-items:center;gap:8px;min-height:58px}.p3d-debug__geometry-thumbnail{display:flex;align-items:center;justify-content:center;width:56px;height:56px;flex:0 0 56px;background:#141820;border:1px solid rgba(255,255,255,.08);border-radius:4px;overflow:hidden}
.p3d-debug__geometry-thumbnail canvas{display:block;width:56px;height:56px}.p3d-debug__geometry-placeholder{color:#697783;font-size:9px;text-align:center;padding:4px}.p3d-debug__geometry-details{min-width:0}
.p3d-debug__resource-title{color:#e7f3ff}.p3d-debug__empty{color:#8796a3;padding:10px}.p3d-debug__copy-status{color:#7ad27a;font-size:9px}
.p3d-debug__idle{display:flex;flex-direction:column;gap:6px}.p3d-debug__idle .p3d-debug__toolbar{margin-bottom:0}
.p3d-debug__graph-view{display:flex;flex-direction:column;flex:1;min-height:0}.p3d-debug__graph-layout{display:grid;grid-template-columns:minmax(420px,1.35fr) minmax(360px,1fr);gap:8px;flex:1;min-height:0}
.p3d-debug__graph-pass{padding:8px;border-bottom:1px solid rgba(255,255,255,.065)}.p3d-debug__graph-pass:last-child{border-bottom:0}.p3d-debug__graph-pass--skipped{opacity:.45}
.p3d-debug__graph-pass-index{color:#66737f;min-width:24px}.p3d-debug__graph-kind{color:#8796a3;font-size:8px;text-transform:uppercase;letter-spacing:.05em}
.p3d-debug__graph-links{display:flex;flex-wrap:wrap;gap:4px;margin-top:5px}.p3d-debug__graph-link{color:#b9c7d2;background:rgba(255,255,255,.055);border-radius:3px;padding:2px 5px;font-size:9px}.p3d-debug__graph-link--skipped{color:#788691;text-decoration:line-through}.p3d-debug__graph-anchor{color:#ffcc66;background:rgba(255,204,102,.1);border-radius:3px;padding:1px 4px;font-size:8px;text-transform:uppercase}
.p3d-debug__graph-events{color:#8796a3;font-size:9px;margin-top:4px}.p3d-debug__resource-head,.p3d-debug__resource-row{display:grid;grid-template-columns:minmax(100px,1fr) 62px 58px minmax(120px,1.4fr);gap:6px;align-items:center;padding:6px 8px}
.p3d-debug__resource-head{position:sticky;top:32px;z-index:1;color:#8796a3;background:#181a20;font-size:8px;text-transform:uppercase;border-bottom:1px solid rgba(255,255,255,.09)}.p3d-debug__resource-row{border-bottom:1px solid rgba(255,255,255,.055)}
.p3d-debug__lifetime{position:relative;height:8px;background:#2d343d;border-radius:4px;overflow:hidden}.p3d-debug__lifetime-bar{position:absolute;top:0;height:100%;min-width:2px;background:#6fb5e3;border-radius:4px}.p3d-debug__lifetime-external{color:#8796a3;font-size:9px}
`,this._applyContainerStyle(),(r??document.body).appendChild(this._container),this._renderIdle(!!this._getView()?._graph),this._autoUpdate=a,this.renderer=o??null}get autoUpdate(){return this._autoUpdate}set autoUpdate(e){this._autoUpdate=e,this._syncHook()}get renderer(){return this._renderer}set renderer(e){this._destroyed||e===this._renderer||(this._renderer?.runners.postrender.remove(this._postrenderListener),this._hooked=!1,this._renderer=e,this._syncHook())}refresh(){if(!this._recording.active)this._snapshot||this._renderIdle(!!this._getView()?._graph);else if(this._getView()&&this._captureRecordingFrame()){if(this._recording.active){let e=this._container.querySelector(`.p3d-debug__button--recording`);e&&(e.textContent=`Stop · ${V(this._recording.frames.length)}`)}else this._renderCurrent()}}destroy(){this._destroyed||(this._destroyed=!0,this._syncHook(),this._renderer=null,this._debugger.reset(),this._geometryThumbnails=null,this._container.remove())}_syncHook(){let e=!!this._renderer&&this._autoUpdate&&!this._destroyed;e!==this._hooked&&(this._hooked=e,e?this._renderer.runners.postrender.add(this._postrenderListener):this._renderer?.runners.postrender.remove(this._postrenderListener))}_applyContainerStyle(){let e=this._container.style;e.position=`fixed`,e.top=`8px`,e.right=`8px`,e.boxSizing=`border-box`,e.overflow=`hidden`,e.background=`rgba(20, 20, 25, 0.96)`,e.color=`#e6e6e6`,e.font=`11px / 1.4 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`,e.padding=`8px 10px`,e.border=`1px solid rgba(255,255,255,0.12)`,e.borderRadius=`6px`,e.zIndex=`9999`,e.userSelect=`text`,e.boxShadow=`0 8px 32px rgba(0,0,0,.35)`,this._applyModeStyle(!1)}_applyModeStyle(e){let t=this._container.style;e?(t.display=`flex`,t.flexDirection=`column`,t.left=`12px`,t.right=`12px`,t.bottom=`12px`,t.width=`auto`,t.minWidth=`0`,t.maxWidth=`none`,t.maxHeight=`none`,t.overflowY=`hidden`):(t.display=`block`,t.flexDirection=``,t.left=`auto`,t.bottom=`auto`,t.width=`230px`,t.minWidth=`0`,t.maxWidth=`calc(100vw - 16px)`,t.maxHeight=`calc(100vh - 16px)`,t.overflowY=`auto`)}_renderIdle(e){let t=e?`idle`:`not-ready`;if(this._container.dataset.debugState===t)return;let{shell:n,toolbar:r}=this._beginShell(t);r.appendChild(B(`div`,`p3d-debug__title`,`RenderGraph Debugger`));let i=this._button(`Record`,()=>this._startRecording());i.disabled=!e,r.appendChild(i),n.appendChild(B(`div`,`p3d-debug__subtle`,e?`Ready. No render data is captured until recording starts.`:`RenderGraph — not yet initialised`))}_renderCurrent(){if(this._recording.active){this._renderRecording();return}if(!this._snapshot){this._renderIdle(!!this._getView()?._graph);return}if(this._collapsed){this._renderCollapsed();return}this._applyModeStyle(!0),this._clear(),this._container.dataset.debugState=`snapshot`,this._container.appendChild(this._renderToolbar(this._snapshot)),this._container.appendChild(this._renderReviewTabs());let e=this._reviewView===`render-graph`?this._graphMetrics(this._snapshot.graph):void 0;this._recording.frames.length>0&&this._container.appendChild(this._renderTimeline(e)),this._reviewView===`workload`?(this._container.appendChild(this._renderSummary(this._snapshot)),this._container.appendChild(this._renderWorkspace(this._snapshot))):this._container.appendChild(this._renderGraphView(this._snapshot,e))}_renderCollapsed(){let{toolbar:e}=this._beginShell(`collapsed`);this._container.style.width=`auto`,e.appendChild(this._button(`Open Debugger`,()=>{this._collapsed=!1}))}_renderRecording(){let{shell:e,toolbar:t}=this._beginShell(`recording`),n=B(`div`,`p3d-debug__title`);n.appendChild(B(`span`,`p3d-debug__recording-dot`)),n.appendChild(document.createTextNode(`Recording`)),t.appendChild(n);let r=this._button(`Stop · ${V(this._recording.frames.length)}`,()=>this._stopRecording());r.classList.add(`p3d-debug__button--recording`),t.appendChild(r),e.appendChild(B(`div`,`p3d-debug__subtle`,`Capturing every frame. Stop to review the recording.`))}_beginShell(e){this._applyModeStyle(!1),this._clear(),this._container.dataset.debugState=e;let t=B(`div`,`p3d-debug__idle`),n=B(`div`,`p3d-debug__toolbar`);return t.appendChild(n),this._container.appendChild(t),{shell:t,toolbar:n}}_clear(){this._container.replaceChildren(this._style)}_renderToolbar(e){let t=B(`div`,`p3d-debug__toolbar`);return t.appendChild(B(`div`,`p3d-debug__title`,`${this._reviewView===`workload`?`Workload`:`Render Graph`} · Capture ${e.captureId}`)),this._copyStatus&&t.appendChild(B(`span`,`p3d-debug__copy-status`,this._copyStatus)),this._recording.frames.length>0&&t.appendChild(this._button(`Copy Recording`,()=>this._copyJSON(this._recording.toJSON(),`Recording copied`))),t.appendChild(this._button(`Copy Frame`,()=>this._copyJSON(e,`Frame copied`))),t.appendChild(this._button(`Record`,()=>this._startRecording())),t.appendChild(this._button(`Hide`,()=>{this._collapsed=!0})),t}_renderReviewTabs(){let e=B(`div`,`p3d-debug__tabs`);e.setAttribute(`role`,`tablist`);for(let[t,n]of[[`workload`,`Workload`],[`render-graph`,`Render Graph`]]){let r=this._button(n,()=>{this._reviewView=t,this._copyStatus=``,t===`workload`&&this._normalizeSelection()});r.classList.add(`p3d-debug__tab`),r.setAttribute(`role`,`tab`),r.setAttribute(`aria-selected`,String(this._reviewView===t)),this._reviewView===t&&(r.classList.add(`p3d-debug__button--active`),r.disabled=!0),e.appendChild(r)}return e}_renderSummary(e){let t=B(`div`,`p3d-debug__summary`);return t.appendChild(this._metric(`Batches`,e.summary.batchCount)),t.appendChild(this._metric(`Draws`,e.summary.drawCallCount)),t.appendChild(this._metric(`Meshes`,e.summary.meshCount)),t.appendChild(this._metric(`Instances`,e.summary.drawnInstanceCount??`${V(e.summary.sourceInstanceCount)} src`)),t.appendChild(this._metric(`Triangles`,this._snapshotTriangles(e))),t}_renderTimeline(e){let t=this._recording.frames,n=t.length-1,r=this._selectedFrame??n,i=t[r],a=B(`div`,`p3d-debug__timeline`),o=B(`div`,`p3d-debug__timeline-head`),s=this._reviewView===`workload`,c=s?this._findWorkChangeFrame(r,-1):r-1,l=-1;s?l=this._findWorkChangeFrame(r,1):r<n&&(l=r+1);let u=this._button(s?`‹ Change`:`‹ Frame`,()=>this._selectRecordedFrame(c)),d=this._button(s?`Change ›`:`Frame ›`,()=>this._selectRecordedFrame(l));u.disabled=c<0,d.disabled=l<0,o.appendChild(u);let f=B(`div`,`p3d-debug__timeline-label`),p=r===0?`Baseline · Frame 1/${t.length}`:`Frame ${r+1}/${t.length}`,m=s?this._workloadFrameDetail(i):`${e.activePasses.length}/${i.snapshot.graph.passes.length} active · ${i.snapshot.graph.resources.length} resources`;f.appendChild(document.createTextNode(`${p} · ${Qt(i.elapsedMs)} · ${m}`)),o.appendChild(f),o.appendChild(d),a.appendChild(o);let h=B(`input`,`p3d-debug__timeline-range`);if(h.type=`range`,h.min=`0`,h.max=String(n),h.step=`1`,h.value=String(r),h.disabled=t.length<2,h.setAttribute(`aria-label`,`Recorded frame`),h.onchange=()=>{this._selectRecordedFrame(Number(h.value)),this._renderCurrent()},h.onwheel=e=>{if(t.length<2)return;e.preventDefault(),e.stopPropagation();let i=e.deltaY>0||e.deltaX>0?1:-1;this._selectRecordedFrame(Math.max(0,Math.min(n,r+i))),this._renderCurrent()},a.appendChild(h),s){let e=B(`div`,`p3d-debug__timeline-markers`),r=Math.max(1,n);for(let n=0;n<t.length;n++){let i=t[n],a=i.drawRebuiltBatchPassCount>0,o=i.bundleRecordedBatchPassCount>0||i.bundleInvalidatedBatchPassCount>0;if(!a&&!o&&i.firstCaptureBatchPassCount===0)continue;let s=B(`span`,`p3d-debug__timeline-marker${a?``:o?` p3d-debug__timeline-marker--bundle`:` p3d-debug__timeline-marker--first`}`);s.style.left=`${n/r*100}%`;let c=[];a&&c.push(H(i.drawRebuiltBatchPassCount,`draw rebuild`)),i.bundleRecordedBatchPassCount>0&&c.push(H(i.bundleRecordedBatchPassCount,`bundle recording`)),i.bundleInvalidatedBatchPassCount>0&&c.push(H(i.bundleInvalidatedBatchPassCount,`pending bundle`)),s.title=`Frame ${n+1}: ${c.length>0?c.join(` · `):`first capture`}`,e.appendChild(s)}a.appendChild(e)}return a}_renderGraphView(e,t){let n=B(`div`,`p3d-debug__graph-view`);n.appendChild(this._renderGraphSummary(e.graph,t));let r=B(`div`,`p3d-debug__graph-layout`);return r.appendChild(this._renderGraphPasses(e.graph)),r.appendChild(this._renderGraphResources(e.graph,t.activePasses)),n.appendChild(r),n}_renderGraphSummary(e,t){let n=B(`div`,`p3d-debug__summary`);return n.appendChild(this._metric(`Active passes`,t.activePasses.length)),n.appendChild(this._metric(`Skipped passes`,t.skippedPasses)),n.appendChild(this._metric(`Resources`,e.resources.length)),n.appendChild(this._metric(`Transient`,t.transientResources)),n.appendChild(this._metric(`Imported`,t.importedResources)),n}_graphMetrics(e){let t=e.passes.filter(e=>e.active),n=e.resources.filter(e=>e.kind===`transient`).length;return{activePasses:t,importedResources:e.resources.length-n,skippedPasses:e.passes.length-t.length,transientResources:n}}_renderGraphPasses(e){let t=B(`div`,`p3d-debug__panel`);t.appendChild(B(`div`,`p3d-debug__panel-title`,`Declared Passes & Dependencies`));for(let n=0;n<e.passes.length;n++){let r=e.passes[n],i=B(`div`,`p3d-debug__graph-pass${r.active?``:` p3d-debug__graph-pass--skipped`}`),a=B(`div`,`p3d-debug__row p3d-debug__row--spread`),o=B(`div`,`p3d-debug__row`),s=B(`span`,`p3d-debug__graph-pass-index`,`D${n}`);s.title=`Declaration order`,o.appendChild(s);let c=B(`span`,`p3d-debug__graph-pass-index`,`E${r.passIdx??`—`}`);c.title=`Active execution order`,o.appendChild(c),o.appendChild(B(`span`,`p3d-debug__pass-name`,r.name)),o.appendChild(B(`span`,`p3d-debug__graph-kind`,r.sceneWorkload===null?`graph operation`:`${r.sceneWorkload} scene`)),r.isAnchored&&o.appendChild(B(`span`,`p3d-debug__graph-anchor`,`anchored output`)),r.finishedColors.length>0&&o.appendChild(B(`span`,`p3d-debug__graph-anchor`,`finishes a colour`)),a.appendChild(o),a.appendChild(this._status(r.active?`active`:`skipped`)),i.appendChild(a),r.description&&i.appendChild(B(`div`,`p3d-debug__pass-description`,r.description));let l=B(`div`,`p3d-debug__graph-links`);if(r.dependsOn.length===0)l.appendChild(B(`span`,`p3d-debug__graph-link`,`no dependencies`));else for(let t=0;t<r.dependsOn.length;t++){let n=e.passes[r.dependsOn[t]],i=n?.active?`active`:`skipped`;l.appendChild(B(`span`,`p3d-debug__graph-link${i===`skipped`?` p3d-debug__graph-link--skipped`:``}`,`← ${n?.name??`?`} · ${i}`))}i.appendChild(l);for(let t=0;t<r.accesses.length;t++)i.appendChild(this._renderAccessLine(e,r.accesses[t]));for(let[t,n]of[[`Acquire`,r.acquires],[`Release`,r.releases]])n.length>0&&i.appendChild(B(`div`,`p3d-debug__graph-events`,`${t}: ${n.map(t=>this._resourceName(e,t)).join(`, `)}`));t.appendChild(i)}return t}_renderGraphResources(e,t){let n=B(`div`,`p3d-debug__panel`);n.appendChild(B(`div`,`p3d-debug__panel-title`,`Resource Lifetimes`));let r=B(`div`,`p3d-debug__resource-head`);for(let e of[`Resource`,`Kind`,`Type`,`Lifetime`])r.appendChild(B(`span`,``,e));n.appendChild(r);let i=Math.max(1,t.length);for(let r=0;r<e.resources.length;r++){let a=e.resources[r],o=B(`div`,`p3d-debug__resource-row`);if(o.appendChild(B(`span`,`p3d-debug__resource-title`,this._resourceName(e,a.id))),o.appendChild(B(`span`,`p3d-debug__subtle`,a.kind)),o.appendChild(B(`span`,`p3d-debug__subtle`,a.type)),a.firstUse===null||a.lastUse===null)o.appendChild(B(`span`,`p3d-debug__lifetime-external`,a.kind===`imported`?`external`:`unused this frame`));else{let e=B(`span`,`p3d-debug__lifetime`);e.title=`${t[a.firstUse]?.name??`active pass ${a.firstUse}`} → ${t[a.lastUse]?.name??`active pass ${a.lastUse}`}`;let n=B(`span`,`p3d-debug__lifetime-bar`);n.style.left=`${a.firstUse/i*100}%`,n.style.width=`${(a.lastUse-a.firstUse+1)/i*100}%`,e.appendChild(n),o.appendChild(e)}n.appendChild(o)}return n}_renderWorkspace(e){let t=B(`div`,`p3d-debug__workspace`);return t.appendChild(this._renderPassList(e)),t.appendChild(this._renderBatchTable(e)),t.appendChild(this._renderInspector(e)),t}_renderPassList(e){let t=B(`div`,`p3d-debug__panel`);t.appendChild(B(`div`,`p3d-debug__panel-title`,`Scene Passes`));let n=this._workloadPasses(e);if(n.length===0)return t.appendChild(B(`div`,`p3d-debug__empty`,`No shaded or shadow scene passes in this frame.`)),t;for(let r=0;r<n.length;r++){let i=n[r],a=this._passMetrics(e,i.name),o=B(`button`,`p3d-debug__pass-button${i.name===this._selectedPass?` p3d-debug__pass-button--selected`:``}${i.active?``:` p3d-debug__pass-button--inactive`}`);o.type=`button`,o.appendChild(B(`span`,`p3d-debug__row p3d-debug__row--spread`));let s=o.firstElementChild;s.appendChild(B(`span`,`p3d-debug__pass-name`,i.name));let c=B(`span`,`p3d-debug__status-group`);if(c.appendChild(this._drawBuildStatus(this._workloadStatus(i,a))),a.bundle!==`empty`&&a.bundle!==`not-used`&&c.appendChild(this._bundleStatus(a.bundle)),s.appendChild(c),i.description){let e=B(`span`,`p3d-debug__pass-description`,i.description);e.title=i.description,o.appendChild(e)}o.appendChild(B(`span`,`p3d-debug__pass-stats`,`${H(a.batches,`batch`,`batches`)} · ${H(a.draws,`draw`)} · ${V(a.triangles)} tris`)),o.onpointerdown=e=>{e.button===0&&(this._selectedPass=i.name,this._selectedBatch=null,this._selectedDraw=null,this._normalizeSelection(),this._renderCurrent())},t.appendChild(o)}return t}_renderBatchTable(e){let t=B(`div`,`p3d-debug__panel`),n=e.graph.passes.find(e=>e.name===this._selectedPass);t.appendChild(B(`div`,`p3d-debug__panel-title`,n?`${n.name} batches`:`Batches`));let r=this._selectedPass?this._batchPasses(e,this._selectedPass):[];if(r.length===0)return t.appendChild(B(`div`,`p3d-debug__empty`,`No retained mesh batches for this pass.`)),t;let i=B(`div`,`p3d-debug__batch-head`);for(let e of[`Batch`,`Draw cache`,`Bundle`,`Mesh`,`Draw`,`Geo`,`Mat`,`Tex`,`Tris`])i.appendChild(B(`span`,e===`Batch`||e===`Draw cache`||e===`Bundle`?``:`p3d-debug__cell-number`,e));t.appendChild(i);for(let e=0;e<r.length;e++){let n=r[e],i=B(`button`,`p3d-debug__batch-row${n.batch.id===this._selectedBatch?` p3d-debug__batch-row--selected`:``}`);i.type=`button`,i.appendChild(B(`span`,``,n.batch.label)),i.appendChild(this._drawBuildStatus(n.pass.drawBuild.status)),i.appendChild(n.pass.bundle.status===`not-used`?B(`span`,`p3d-debug__subtle`,`—`):this._bundleStatus(n.pass.bundle.status)),i.appendChild(B(`span`,`p3d-debug__cell-number`,V(n.pass.renderableCount))),i.appendChild(B(`span`,`p3d-debug__cell-number`,V(n.pass.drawCallCount)));let a=this._passResourceCounts(n.pass);i.appendChild(B(`span`,`p3d-debug__cell-number`,V(a.geometries))),i.appendChild(B(`span`,`p3d-debug__cell-number`,V(a.materials))),i.appendChild(B(`span`,`p3d-debug__cell-number`,V(a.textures))),i.appendChild(B(`span`,`p3d-debug__cell-number`,V(this._passTriangles(n.pass)))),i.onpointerdown=e=>{e.button===0&&(this._selectedBatch=n.batch.id,this._selectedDraw=null,this._renderCurrent())},t.appendChild(i)}return t}_renderInspector(e){let t=B(`div`,`p3d-debug__panel`);t.appendChild(B(`div`,`p3d-debug__panel-title`,`Inspector`));let n=this._selectedPass?this._batchPasses(e,this._selectedPass).find(e=>e.batch.id===this._selectedBatch):void 0;if(!n){let n=e.graph.passes.find(e=>e.name===this._selectedPass)?.active?`No scene draws were submitted for this pass.`:`Pass skipped this frame.`;return t.appendChild(B(`div`,`p3d-debug__empty`,this._selectedPass?n:`Select a draw pass.`)),t}return t.appendChild(this._renderBatchSummary(e,n)),t.appendChild(this._renderDrawBuildCauses(n.pass.drawBuild)),t.appendChild(this._renderBundleDetails(n.pass.bundle)),t.appendChild(this._renderDrawList(e,n.pass)),t}_renderBatchSummary(e,t){let n=B(`div`,`p3d-debug__section`),r=B(`div`,`p3d-debug__row p3d-debug__row--spread`);r.appendChild(B(`div`,`p3d-debug__section-title`,`${t.batch.label} · ${t.pass.name}`));let i=B(`div`,`p3d-debug__status-group`);i.appendChild(this._drawBuildStatus(t.pass.drawBuild.status)),t.pass.bundle.status!==`not-used`&&i.appendChild(this._bundleStatus(t.pass.bundle.status)),r.appendChild(i),n.appendChild(r);let a=e.graph.passes.find(e=>e.name===t.pass.name);a?.description&&n.appendChild(B(`div`,`p3d-debug__pass-description`,a.description));let o=B(`div`,`p3d-debug__facts`),s=this._passResourceCounts(t.pass);return o.appendChild(this._metric(`Meshes`,t.pass.renderableCount)),o.appendChild(this._metric(`Draws`,t.pass.drawCallCount)),o.appendChild(this._metric(`Instances`,t.pass.drawnInstanceCount??`${V(t.pass.sourceInstanceCount)} src`)),o.appendChild(this._metric(`Geometries`,s.geometries)),o.appendChild(this._metric(`Materials`,s.materials)),o.appendChild(this._metric(`Textures`,s.textures)),n.appendChild(o),n}_renderDrawBuildCauses(e){let t=B(`div`,`p3d-debug__section`);if(t.appendChild(B(`div`,`p3d-debug__section-title`,`Draw rebuild causes`)),e.status===`dynamic`)return t.appendChild(B(`div`,`p3d-debug__subtle`,`Regenerated every frame by pass policy.`)),t;if(e.status===`repacked`&&t.appendChild(B(`div`,`p3d-debug__subtle`,`Kept the built commands; only their instance ranges moved.`)),e.causes.length===0)return e.status!==`repacked`&&t.appendChild(B(`div`,`p3d-debug__subtle`,`Draw command list reused without rebuilding.`)),t;for(let n=0;n<e.causes.length;n++){let r=e.causes[n],i=$t(r.code);r.meshIds?.length&&(i+=` · meshes ${tn(r.meshIds)}`),r.previous!==void 0&&r.current!==void 0&&(i+=` · ${r.previous} → ${r.current}`),t.appendChild(B(`div`,`p3d-debug__cause`,i))}return t}_renderBundleDetails(e){let t=B(`div`,`p3d-debug__section`);if(t.appendChild(B(`div`,`p3d-debug__section-title`,`WebGPU bundle`)),e.status===`not-used`)return t.appendChild(B(`div`,`p3d-debug__subtle`,`No WebGPU render bundle is used by this pass.`)),t;if(e.status===`first-capture`)return t.appendChild(B(`div`,`p3d-debug__subtle`,`Baseline captured; prior bundle activity is unknown.`)),t;if(e.status===`reused`)return t.appendChild(B(`div`,`p3d-debug__subtle`,`Recorded bundle reused without re-encoding.`)),t;let n=Xt[e.causes[0].code];return e.status===`invalidated`&&(n+=` The bundle was still pending when this snapshot was captured.`),t.appendChild(B(`div`,`p3d-debug__cause p3d-debug__cause--bundle`,n)),t}_renderDrawList(e,t){let n=B(`div`,`p3d-debug__section`);if(n.appendChild(B(`div`,`p3d-debug__section-title`,`Draw calls · ${t.draws.length}`)),t.draws.length===0)return n.appendChild(B(`div`,`p3d-debug__subtle`,`No retained draw commands.`)),n;let r=B(`div`,`p3d-debug__draw-row p3d-debug__subtle`);for(let e of[`#`,`Inst`,`Tris`,`Mat`,`Tex`,`Geometry`]){let t=B(`span`,``,e);e===`Inst`&&(t.title=`Source instances → drawn instances when culling changes the count`),e===`Tris`&&(t.title=`Source triangles → drawn triangles when culling changes the count`),r.appendChild(t)}n.appendChild(r);for(let r=0;r<t.draws.length;r++){let i=t.draws[r],a=i.index===this._selectedDraw,o=B(`button`,`p3d-debug__draw-row${a?` p3d-debug__draw-row--selected`:``}`);o.type=`button`,o.setAttribute(`aria-expanded`,String(a)),o.appendChild(B(`span`,``,`${a?`▾`:`▸`} ${i.index}`));let s=B(`span`);i.drawnInstanceCount===null?s.textContent=`${V(i.sourceInstanceCount)}*`:i.drawnInstanceCount===i.sourceInstanceCount?s.textContent=V(i.drawnInstanceCount):(s.title=`Source instances → drawn instances`,s.appendChild(B(`span`,`p3d-debug__count-source`,V(i.sourceInstanceCount))),s.appendChild(B(`span`,`p3d-debug__count-arrow`,`→`)),s.appendChild(B(`span`,`p3d-debug__count-drawn`,V(i.drawnInstanceCount)))),o.appendChild(s);let c=B(`span`);i.sourceTriangleCount!==null&&i.drawnTriangleCount!==null&&i.drawnTriangleCount!==i.sourceTriangleCount?(c.title=`Source triangles → drawn triangles`,c.appendChild(B(`span`,`p3d-debug__count-source`,V(i.sourceTriangleCount))),c.appendChild(B(`span`,`p3d-debug__count-arrow`,`→`)),c.appendChild(B(`span`,`p3d-debug__count-drawn`,V(i.drawnTriangleCount)))):c.textContent=V(i.drawnTriangleCount??i.sourceTriangleCount??0),o.appendChild(c),o.appendChild(B(`span`,``,String(i.materialIds.length))),o.appendChild(B(`span`,``,String(i.textureIds.length)));let l=i.geometryIds.map(t=>e.geometries.find(e=>e.id===t)).filter(en),u=B(`span`,`p3d-debug__geometry-cell`),d=l.slice(0,3);for(let e=0;e<d.length;e++)u.appendChild(this._renderGeometryThumbnail(d[e],!0));l.length>d.length&&u.appendChild(B(`span`,`p3d-debug__geometry-more`,`+${l.length-d.length}`)),o.appendChild(u),o.onpointerdown=e=>{if(e.button!==0)return;let t=o.closest(`.p3d-debug__panel`)?.scrollTop??0;this._selectedDraw=a?null:i.index,this._renderCurrent();let n=this._container.querySelectorAll(`.p3d-debug__panel`)[2];n&&(n.scrollTop=t)},n.appendChild(o),a&&n.appendChild(this._renderDrawInspector(e,i))}return t.draws.some(e=>e.drawnInstanceCount===null)&&n.appendChild(B(`div`,`p3d-debug__subtle`,`* GPU-cull survivor count requires readback.`)),t.draws.some(e=>e.drawnInstanceCountStatus===`cpu-mirror`)&&n.appendChild(B(`div`,`p3d-debug__subtle`,`GPU-cull survivor counts mirrored on CPU.`)),n}_renderDrawInspector(e,t){let n=B(`div`,`p3d-debug__draw-details`);n.appendChild(B(`div`,`p3d-debug__subtle`,`${t.form} · pipeline ${Math.floor(t.batchKey/2**32)} · geometry ${t.batchKey%2**32}`)),n.appendChild(B(`div`,`p3d-debug__subtle`,`${t.topology} · ${t.indexCount} indices · first ${t.firstIndex} · base vertex ${t.baseVertex}`));let r=t.sourceMeshIds.slice(0,50),i=r.map(t=>e.meshes.find(e=>e.id===t)).filter(en);if(i.length>0){n.appendChild(B(`div`,`p3d-debug__resource-title`,`Meshes · ${t.sourceMeshIds.length}`));for(let e of i)n.appendChild(B(`div`,`p3d-debug__resource`,`${e.label??e.type} #${e.id}`));t.sourceMeshIds.length>r.length&&n.appendChild(B(`div`,`p3d-debug__subtle`,`…and ${t.sourceMeshIds.length-r.length} more meshes`))}for(let r of t.materialIds){let t=e.materials.find(e=>e.id===r);if(!t)continue;let i=B(`div`,`p3d-debug__resource`);i.appendChild(B(`div`,`p3d-debug__resource-title`,`${t.type} #${t.id}`));for(let n of t.textures){let t=e.textures.find(e=>e.id===n.textureId);i.appendChild(B(`div`,`p3d-debug__subtle`,`${n.name??`slot ${n.slot}`} → ${t?.label??`texture ${n.textureId}`}${t?` · ${t.width}×${t.height} ${t.format??``} · ${t.mipLevelCount} mips`:``}`))}n.appendChild(i)}for(let r of t.geometryIds){let t=e.geometries.find(e=>e.id===r);t&&n.appendChild(this._renderGeometryCard(t))}return n}_renderGeometryCard(e){let t=B(`div`,`p3d-debug__resource p3d-debug__geometry-card`);t.appendChild(this._renderGeometryThumbnail(e,!1));let n=B(`div`,`p3d-debug__geometry-details`);return n.appendChild(B(`div`,`p3d-debug__resource-title`,`${e.type} #${e.id}`)),n.appendChild(B(`div`,`p3d-debug__subtle`,`${V(e.vertexCount)} vertices · ${V(e.indexCount)} indices`)),n.appendChild(B(`div`,`p3d-debug__subtle`,`${$t(e.topology)}${e.dynamic?` · dynamic`:``}`)),t.appendChild(n),t}_renderGeometryThumbnail(e,t){let n=B(`div`,t?`p3d-debug__geometry-mini`:`p3d-debug__geometry-thumbnail`);n.title=e.type;let r=this._geometryThumbnails.getThumbnailById(e.id);if(r){if(r.status===`ready`){let t=rn(r.canvas);t.setAttribute(`role`,`img`),t.setAttribute(`aria-label`,`${e.type} thumbnail`),n.appendChild(t)}else{let e=B(`div`,`p3d-debug__geometry-placeholder`,t?`—`:`No preview`);e.title=$t(r.reason),n.appendChild(e)}}else n.appendChild(B(`div`,`p3d-debug__geometry-placeholder`,t?`—`:`Unavailable`));return n}_resourceName(e,t){let n=e.resources[t];return n?n.isDefaultColor?`defaultColor`:n.isDefaultDepth?`defaultDepth`:`${n.kind===`transient`?`T`:`I`}${n.id}:${n.type}`:`resource ${t}`}_renderAccessLine(e,t){let n=this._resourceName(e,t.handleId),r=`◇`,i=`${n} [read]`,a=`#9adfd5`;t.mode===`write_attachment`?(r=`→`,i=`${n} [${t.effectiveLoadOp??`?`}]`,a=t.effectiveLoadOp===`clear`?`#ff9eb4`:`#9ed1ff`):t.mode===`read_attachment`?(r=`↺`,i=`${n} (depthRead)`,a=`#c9b0ff`):t.mode===`produce`?(r=`⊕`,i=`${n} [produce]`,a=`#ffcc66`):t.mode===`sample`&&(r=`⊙`,i=`${n} as ${t.slot}${t.globalGroup===!1?` (own group)`:``}`,a=`#b0e6b0`);let o=B(`div`,`p3d-debug__access`,`${r} ${i}`);return o.style.color=a,o}_metric(e,t){let n=B(`div`,`p3d-debug__metric`);return n.appendChild(B(`span`,`p3d-debug__metric-value`,typeof t==`number`?V(t):t)),n.appendChild(B(`span`,`p3d-debug__metric-label`,e)),n}_status(e){return B(`span`,`p3d-debug__status p3d-debug__status--${e}`,$t(e))}_drawBuildStatus(e){return B(`span`,`p3d-debug__status p3d-debug__status--${e}`,Jt[e])}_bundleStatus(e){return B(`span`,`p3d-debug__status p3d-debug__status--bundle-${e}`,Yt[e])}_button(e,t){let n=B(`button`,`p3d-debug__button`,e);return n.type=`button`,n.onpointerdown=e=>{e.preventDefault(),e.stopPropagation(),e.button===0&&(t(),this._renderCurrent())},n}_startRecording(){if(!this._getView()?._graph)return;this._debugger.reset();let e=[],t=this._debugger.capture(t=>e.push(t));if(t){this._recording.start(),this._snapshot=t,this._selectedFrame=null,this._copyStatus=``,this._geometryThumbnails.clear();for(let t=0;t<e.length;t++)this._captureGeometry(e[t]);this._recordSnapshot(t)}}_captureRecordingFrame(){let e=this._debugger.capture(this._captureGeometry);return e?(this._snapshot=e,this._recordSnapshot(e),e):null}_stopRecording(){this._recording.stop(),this._finishRecording()}_recordSnapshot(e){this._recording.record(e)===`frame-limit`&&this._finishRecording(`Stopped at ${V(this._recording.maxFrames)} frame limit`)}_finishRecording(e=``){this._copyStatus=``,this._reviewView===`workload`?this._selectLatestWorkChangeFrame():this._selectRecordedFrame(this._recording.frames.length-1),this._copyStatus=e}_selectLatestWorkChangeFrame(){let e=this._recording.frames;if(e.length===0)return;let t=this._findWorkChangeFrame(e.length,-1),n=t<0?e.length-1:t;this._selectRecordedFrame(n)}_selectRecordedFrame(e){let t=this._recording.frames[e];t&&(this._selectedFrame=e,this._snapshot=t.snapshot,this._copyStatus=``,this._reviewView===`workload`&&this._normalizeSelection())}_findWorkChangeFrame(e,t){let n=this._recording.frames;for(let r=e+t;r>=0&&r<n.length;r+=t){let e=n[r];if(e.drawRebuiltBatchPassCount>0||e.bundleRecordedBatchPassCount>0||e.bundleInvalidatedBatchPassCount>0)return r}return-1}_workloadFrameDetail(e){let t=[H(e.drawRebuiltBatchPassCount,`draw rebuild`),H(e.bundleRecordedBatchPassCount,`bundle recording`)];return e.bundleInvalidatedBatchPassCount>0&&t.push(H(e.bundleInvalidatedBatchPassCount,`pending bundle`)),t.push(H(e.dynamicDrawBatchPassCount,`dynamic pass`,`dynamic passes`)),t.push(H(e.snapshot.summary.drawCallCount,`draw`)),t.join(` · `)}_copyJSON(e,t){let n=JSON.stringify(e,null,2);navigator.clipboard?navigator.clipboard.writeText(n).then(()=>{this._copyStatus=t,this._renderCurrent()},()=>{this._copyStatus=nn(n)?t:`Copy failed`,this._renderCurrent()}):this._copyStatus=nn(n)?t:`Copy failed`}_normalizeSelection(){let e=this._snapshot;if(!e)return;let t=this._workloadPasses(e);if(this._selectedPass&&t.some(e=>e.name===this._selectedPass)||(this._selectedPass=t.find(e=>e.active)?.name??t[0]?.name??null),!this._selectedPass)return;let n=this._batchPasses(e,this._selectedPass);n.some(e=>e.batch.id===this._selectedBatch)||(this._selectedBatch=n[0]?.batch.id??null),n.find(e=>e.batch.id===this._selectedBatch)?.pass.draws.some(e=>e.index===this._selectedDraw)||(this._selectedDraw=null)}_batchPasses(e,t){let n=[];for(let r=0;r<e.batches.length;r++){let i=e.batches[r].passes.find(e=>e.name===t);i&&n.push({batch:e.batches[r],pass:i})}return n}_workloadPasses(e){return e.graph.passes.filter(e=>e.sceneWorkload!==null)}_workloadStatus(e,t){return e.active?t.drawBuild===`empty`?`no-draws`:t.drawBuild:`skipped`}_passMetrics(e,t){let n=this._batchPasses(e,t),r=0,i=0,a=/* @__PURE__ */ new Set,o=/* @__PURE__ */ new Set;for(let e=0;e<n.length;e++){let t=n[e].pass;r+=t.drawCallCount,i+=this._passTriangles(t),a.add(t.drawBuild.status),o.add(t.bundle.status)}let s=`empty`;a.has(`rebuilt`)?s=`rebuilt`:a.has(`dynamic`)?s=`dynamic`:a.has(`first-capture`)?s=`first-capture`:a.has(`repacked`)?s=`repacked`:a.has(`reused`)&&(s=`reused`);let c=`empty`;return o.has(`invalidated`)?c=`invalidated`:o.has(`recorded`)?c=`recorded`:o.has(`first-capture`)?c=`first-capture`:o.has(`reused`)?c=`reused`:o.has(`not-used`)&&(c=`not-used`),{batches:n.length,draws:r,triangles:i,drawBuild:s,bundle:c}}_snapshotTriangles(e){let t=0;for(let n of e.batches)for(let e of n.passes)t+=this._passTriangles(e);return t}_passTriangles(e){let t=0;for(let n of e.draws)t+=n.drawnTriangleCount??n.sourceTriangleCount??0;return t}_passResourceCounts(e){let t=/* @__PURE__ */ new Set,n=/* @__PURE__ */ new Set,r=/* @__PURE__ */ new Set;for(let i of e.draws){for(let e of i.geometryIds)t.add(e);for(let e of i.materialIds)n.add(e);for(let e of i.textureIds)r.add(e)}return{geometries:t.size,materials:n.size,textures:r.size}}};function B(e,t=``,n){let r=document.createElement(e);return t&&(r.className=t),n!==void 0&&(r.textContent=n),r}function V(e){return e>=1e6?`${(e/1e6).toFixed(e>=1e7?0:1)}m`:e>=1e3?`${(e/1e3).toFixed(e>=1e5?0:1)}k`:e.toLocaleString()}function Qt(e){return e<1e3?`${Math.round(e)}ms`:`${(e/1e3).toFixed(+(e<1e4))}s`}function H(e,t,n=`${t}s`){return`${V(e)} ${e===1?t:n}`}function $t(e){return e.replaceAll(`-`,` `)}function en(e){return e!==void 0}function tn(e){let t=e.slice(0,20).join(`, `);return e.length>20?`${t}, … +${e.length-20}`:t}function nn(e){let t=document.createElement(`textarea`);t.value=e,t.readOnly=!0,t.style.position=`fixed`,t.style.opacity=`0`,t.style.pointerEvents=`none`,document.body.appendChild(t),t.select(),t.setSelectionRange(0,e.length);try{return document.execCommand(`copy`)}catch{return!1}finally{t.remove()}}function rn(e){let t=document.createElement(`canvas`);return t.width=e.width,t.height=e.height,t.getContext(`2d`)?.drawImage(e,0,0),t}const an={name:`velocity`,outputs:{velocity:`vec2<f32>`},interStage:{vCurrentClip:`vec3<f32>`,vPreviousClip:`vec3<f32>`},gpu:{vertex:{end:`
  output.vCurrentClip = clipPosition.xyw;
  output.vPreviousClip = (camera.uPreviousViewProjectionMatrix * worldPosition).xyw;`},fragment:{end:`
  {
    let currentNdc = input.vCurrentClip.xy / input.vCurrentClip.z;
    let previousNdc = input.vPreviousClip.xy / input.vPreviousClip.z;
    outputs.velocity = clamp((currentNdc - previousNdc) * vec2<f32>(0.5, -0.5), vec2<f32>(-1.0), vec2<f32>(1.0));
  }`}},gl:{vertex:{end:`
  vCurrentClip = gl_Position.xyw;
  vPreviousClip = (uPreviousViewProjectionMatrix * worldPosition).xyw;`},fragment:{end:`
  {
    vec2 currentNdc = vCurrentClip.xy / vCurrentClip.z;
    vec2 previousNdc = vPreviousClip.xy / vPreviousClip.z;
    outputs.velocity = clamp((currentNdc - previousNdc) * 0.5, -1.0, 1.0);
  }`}}},on={name:`velocity`,format:`rg16float`,bits:{opaque:an}},sn={gpu:`
fn effect(uv: vec2<f32>) -> vec4<f32> {
  let velocity = sampleColor(uv).xy;
  let up = sign(projectionScale().y);
  let pixels = vec2<f32>(velocity.x, velocity.y * up) / texel();
  let speed = length(pixels);
  let direction = select(pixels, vec2<f32>(1.0, 0.0), speed <= 1e-6);
  let hue = atan2(direction.y, direction.x) * 0.15915494;
  let rgb = clamp(abs(fract(hue + vec3<f32>(0.0, 2.0 / 3.0, 1.0 / 3.0)) * 6.0 - 3.0) - 1.0, vec3<f32>(0.0), vec3<f32>(1.0));
  return vec4<f32>(rgb * min(speed * fx.uVelocityScale, 1.0), 1.0);
}
`,gl:`
vec4 effect(vec2 uv) {
  vec2 velocity = sampleColor(uv).xy;
  float up = sign(projectionScale().y);
  vec2 pixels = vec2(velocity.x, velocity.y * up) / texel();
  float speed = length(pixels);
  vec2 direction = mix(pixels, vec2(1.0, 0.0), step(speed, 1e-6));
  float hue = atan(direction.y, direction.x) * 0.15915494;
  vec3 rgb = clamp(abs(fract(hue + vec3(0.0, 2.0 / 3.0, 1.0 / 3.0)) * 6.0 - 3.0) - 1.0, 0.0, 1.0);
  return vec4(rgb * min(speed * uVelocityScale, 1.0), 1.0);
}
`};var cn=class e extends ue{static defaultOptions={stage:`afterToneMapping`,scale:.25};requiredOutputs=[on];uniforms=new y({uVelocityScale:{value:0,type:`f32`}});constructor(t={}){let{scale:n,...r}={...e.defaultOptions,...b(t)};super(r),this.scale=n}get scale(){return this.uniforms.uniforms.uVelocityScale}set scale(e){this.uniforms.uniforms.uVelocityScale=e,this.uniforms.update()}build(e,t){e.addPass(new A({renderer:t.renderer,label:`VelocityViewer`,fragment:sn,uniforms:this.uniforms,reads:{color:e.getSceneOutput(on)},writes:t.output}))}};const ln={world:`let rbHalf = input.aRibbon.w * 0.5 / length((rbSide * modelMatrix3) * normalScale);`,pixels:`
  let rbClipSide = camera.uViewProjectionMatrix * vec4<f32>(rbSide, 0.0);
  let rbW = max(abs(clipPosition.w), 1e-6);
  let rbPixels = (rbClipSide.xy * rbW - clipPosition.xy * rbClipSide.w) / (rbW * rbW) * camera.uFrameSize * 0.5;
  let rbHalf = input.aRibbon.w * 0.5 / max(length(rbPixels), 1e-6);`},un={world:`float rbHalf = aRibbon.w * 0.5 / length((rbSide * modelMatrix3) * normalScale);`,pixels:`
  vec4 rbClipSide = uViewProjectionMatrix * vec4(rbSide, 0.0);
  float rbW = max(abs(gl_Position.w), 1e-6);
  vec2 rbPixels = (rbClipSide.xy * rbW - gl_Position.xy * rbClipSide.w) / (rbW * rbW) * uFrameSize * 0.5;
  float rbHalf = aRibbon.w * 0.5 / max(length(rbPixels), 1e-6);`};function dn(e){return`{
  let rbTangent = modelMatrix3 * input.aRibbon.xyz;
  let rbBack = vec3<f32>(camera.uViewMatrix[0][2], camera.uViewMatrix[1][2], camera.uViewMatrix[2][2]);
  let rbRight = vec3<f32>(camera.uViewMatrix[0][0], camera.uViewMatrix[1][0], camera.uViewMatrix[2][0]);
  let rbToCamera = mix(camera.uCameraPosition - worldPosition.xyz, rbBack, camera.uProjectionMatrix[3][3]);
  let rbCross = cross(rbTangent, rbToCamera);
  let rbCrossSq = dot(rbCross, rbCross);
  let rbSide = select(
    rbRight,
    rbCross * inverseSqrt(max(rbCrossSq, 1e-30)),
    rbCrossSq > 1e-12 * dot(rbTangent, rbTangent) * dot(rbToCamera, rbToCamera)
  );
  ${ln[e]}
  worldPosition = vec4<f32>(worldPosition.xyz + rbSide * rbHalf, 1.0);
  clipPosition = camera.uViewProjectionMatrix * worldPosition;
  let rbView = normalize(rbToCamera);
  let rbAlong = rbTangent * inverseSqrt(max(dot(rbTangent, rbTangent), 1e-30));
  let rbAcross = rbView - rbAlong * dot(rbAlong, rbView);
  worldNormal = normalize(rbAcross + rbView * (1.0 - length(rbAcross))) + rbSide * sign(input.aRibbon.w);
}`}function fn(e){return`{
  vec3 rbTangent = modelMatrix3 * aRibbon.xyz;
  vec3 rbBack = vec3(uViewMatrix[0][2], uViewMatrix[1][2], uViewMatrix[2][2]);
  vec3 rbRight = vec3(uViewMatrix[0][0], uViewMatrix[1][0], uViewMatrix[2][0]);
  vec3 rbToCamera = mix(uCameraPosition - worldPosition.xyz, rbBack, uProjectionMatrix[3][3]);
  vec3 rbCross = cross(rbTangent, rbToCamera);
  float rbCrossSq = dot(rbCross, rbCross);
  vec3 rbSide = rbCrossSq > 1e-12 * dot(rbTangent, rbTangent) * dot(rbToCamera, rbToCamera)
    ? rbCross * inversesqrt(max(rbCrossSq, 1e-30))
    : rbRight;
  ${un[e]}
  worldPosition = vec4(worldPosition.xyz + rbSide * rbHalf, 1.0);
  gl_Position = uViewProjectionMatrix * worldPosition;
  vec3 rbView = normalize(rbToCamera);
  vec3 rbAlong = rbTangent * inversesqrt(max(dot(rbTangent, rbTangent), 1e-30));
  vec3 rbAcross = rbView - rbAlong * dot(rbAlong, rbView);
  worldNormal = normalize(rbAcross + rbView * (1.0 - length(rbAcross))) + rbSide * sign(aRibbon.w);
}`}function pn(e,t){return{name:e,level:`shape`,attributes:{aRibbon:`float32x4`},gpu:{vertex:{afterTransform:dn(t)}},gl:{vertex:{afterTransform:fn(t)}}}}const mn={world:pn(`ribbonWorld`,`world`),pixels:pn(`ribbonPixels`,`pixels`)};function hn(e){return new t({data:e,usage:r.VERTEX|r.COPY_DST})}function gn(e,t){let n=new e.constructor(e.length*2);for(let r=0,i=e.length/t;r<i;r++)for(let i=0;i<t;i++){let a=e[r*t+i];n[r*2*t+i]=a,n[(r*2+1)*t+i]=a}return n}function _n(e,t,n,r,i){let a=0,o=0,s=0,c=0;for(let l=0;l<t.length;l++){let u=t[l];if(u===0)continue;let d=a+(u-1)*3,f=0,p=e[a],m=e[a+1],h=e[a+2],g=p,_=m,v=h;for(;a<=d;a+=3){let t=a<d?a+3:a,l=e[t],u=e[t+1],y=e[t+2],b=g-p,x=_-m,S=v-h,C=l-p,w=u-m,ee=y-h;f+=Math.sqrt(b*b+x*x+S*S),n[o]=g,n[o+1]=_,n[o+2]=v,n[o+3]=g,n[o+4]=_,n[o+5]=v,r[s]=C,r[s+1]=w,r[s+2]=ee,r[s+4]=C,r[s+5]=w,r[s+6]=ee,i[c]=f,i[c+1]=0,i[c+2]=f,i[c+3]=1,o+=6,s+=8,c+=4,p=g,m=_,h=v,g=l,_=u,v=y}}}function vn(e,t){return t===void 0?[e]:typeof t==`number`?Array(Math.floor(e/t)).fill(t):t}var yn=class e extends ne{static defaultOptions={width:.1,widthUnits:`world`,dynamic:!1};widthUnits;_lineSizes;constructor(t){let{points:n,pointsPerLine:r,width:i,widthUnits:a,colors:o,pointAttributes:s,dynamic:c}={...e.defaultOptions,...b(t)},l=Math.floor(n.length/3),u=vn(l,r),d=l*2,f=new Float32Array(d*3),p=new Float32Array(d*4),m=new Float32Array(d*2);_n(n,u,f,p,m);let h=0;for(let e=0;e<l;e++){let t=typeof i==`number`?i:i[e];p[e*8+3]=-t,p[e*8+7]=t,h=Math.max(h,t)}let g=0;for(let e=0;e<u.length;e++)g+=Math.max(u[e]-1,0);let _=d>65536?new Uint32Array(g*6):new Uint16Array(g*6),v=0,y=0;for(let e=0;e<u.length;e++){for(let t=0;t<u[e]-1;t++){let e=(y+t)*2;_[v++]=e,_[v++]=e+1,_[v++]=e+2,_[v++]=e+1,_[v++]=e+3,_[v++]=e+2}y+=u[e]}let x=Se(f,6),S=a===`world`?h*.5:0;x.min.set(x.min.x-S,x.min.y-S,x.min.z-S),x.max.set(x.max.x+S,x.max.y+S,x.max.z+S),super({positions:f,uvs:m,colors:o&&gn(o,4),indices:_,dynamic:c,bounds3D:x,interleave:!1,topology:`triangle-list`,extraBits:[mn[a]]}),this.addAttribute(`aRibbon`,{buffer:hn(p),format:`float32x4`});for(let e in s){let t=s[e],n=t.length/l;this.addAttribute(e,{buffer:hn(gn(t,n)),format:Ee(t,n,!1)})}this.widthUnits=a,this._lineSizes=u,this.widthUnits===`pixels`&&this.boundsSphere.makeEmpty()}setPoints(e){let t=this.attributes;_n(e,this._lineSizes,t.aPosition.buffer.data,t.aRibbon.buffer.data,t.aUV.buffer.data),t.aPosition.buffer.update(),t.aRibbon.buffer.update(),t.aUV.buffer.update()}};const bn={name:`noExposure`,gpu:{fragment:{end:`finalColor = albedo;`}},gl:{fragment:{end:`finalColor = albedo;`}}},xn=.2,Sn=.014,Cn=.22,wn=.11,Tn=.33,En=.18,Dn=.085,On=.15,kn=1.22,An=0xffffff,jn=.25,Mn=.5,Nn=.25,Pn=.25,Fn=[`x`,`y`,`z`],In=[`yz`,`xz`,`xy`],U=[new F(1,0,0),new F(0,1,0),new F(0,0,1)],Ln=U[1],Rn=U[2],zn=new j,Bn=new M,W=new F,G=new F;var Vn=class{_sets;constructor(e){let t=Un();this._sets={translate:qn(e,[...Jn(t.shaft,t.head,Cn),...Yn(t),Xn(t.sphere,Dn)]),rotate:qn(e,[...Zn(t),Qn(t)]),scale:qn(e,[...Jn(t.scaleShaft,t.tip,wn),...Yn(t),Xn(t.cube,.105)])}}handlesFor(e){return this._sets[e].handles}pose(e,t){this._sets.translate.node.visible=e===`translate`,this._sets.rotate.node.visible=e===`rotate`,this._sets.scale.node.visible=e===`scale`;let n=this._sets[e].handles;for(let e=0;e<n.length;e++){let r=n[e],i=r.index>=0?nr(t,r.index):0;switch(r.kind){case`axis`:r.node.visible=Math.abs(i)<.99;break;case`plane`:r.node.visible=Math.abs(i)>.2,$n(r,t);break;case`ring`:Hn(r,t,i);break;case`viewRing`:er(r,t)}}}paint(e,t,n){let r=this._sets[e].handles;for(let e=0;e<r.length;e++){let i=r[e],a=t!==null&&(i.axis===t||i.axis.length===1&&t.includes(i.axis)),o=a?n.active:Gn(i,n);i.material.baseColor=o,i.material.alpha=a?1:i.restAlpha,i.back&&(i.back.node.material.baseColor=o)}}};function Hn(e,t,n){let r=e.shape,i=e.back,a=U[e.index];W.copyFrom(a).multiplyScalar(-n).add(t),W.magnitudeSquared()<1e-12&&W.copyFrom(U[(e.index+1)%3]),W.normalize(),a.cross(W,G),tr(e.node,G,a,W),r.u.copyFrom(G),r.v.copyFrom(W),G.negate(),W.negate(),tr(i.node,G,a,W),i.shape.u.copyFrom(G),i.shape.v.copyFrom(W);let o=Math.min(Math.max((Math.abs(n)-.8)/.19999999999999996,0),1);i.node.material.alpha=Pn+.75*o}function Un(){let e={tube:.014,radialSegments:6,tubularSegments:64};return{shaft:new D({radiusTop:Sn,radiusBottom:Sn,height:.5800000000000001}),scaleShaft:new D({radiusTop:Sn,radiusBottom:Sn,height:.69}),head:new te({radius:.06,height:Cn,radialSegments:24}),tip:new E({width:wn,height:wn,depth:wn}),square:new le({width:En,height:En}),sphere:new pe({radius:Dn,widthSegments:20,heightSegments:12}),cube:new E({width:On,height:On,depth:On}),halfRing:new he({radius:1,arc:Math.PI,...e}),viewRing:new he({radius:kn,...e,tubularSegments:128})}}function Wn(e,t,n=!1){let r=new k({baseColor:e,alpha:t,alphaMode:`blend`,doubleSided:n,fog:!1,extraBits:[bn]});return r._skipsToneCurve=!0,r.state.depthTest=!1,r.state.depthMask=!1,r}function Gn(e,t){return e.kind===`center`?An:e.kind===`viewRing`?t.active:t[Fn[e.index]]}function Kn(e,t,n){return new ie({geometry:e,material:t,castShadow:!1,receiveShadow:!1,parent:n})}function qn(e,t){let n=new T({visible:!1,parent:e});for(let e of t)e.back&&n.addChild(e.back.node);for(let e of t)n.addChild(e.node);return{node:n,handles:t}}function Jn(e,t,n){let r=1-n;return U.map((i,a)=>{let o=Wn(0,1),s=new T,c=new M().setFromUnitVectors(Ln,i);Kn(e,o,s).position.copyFrom(i).multiplyScalar((xn+r)/2),Kn(t,o,s).position.copyFrom(i).multiplyScalar(1-n/2);for(let e of s.children)e.quaternion.copyFrom(c);return{axis:Fn[a],kind:`axis`,index:a,axes:[a],node:s,material:o,restAlpha:1,shape:{kind:`segment`,start:i.clone().multiplyScalar(xn),end:i.clone().multiplyScalar(1)},back:null}})}function Yn(e){return U.map((t,n)=>{let r=U[(n+1)%3],i=U[(n+2)%3],a=Wn(0,Mn,!0),o=Kn(e.square,a);return o.quaternion.setFromUnitVectors(Rn,t),{axis:In[n],kind:`plane`,index:n,axes:[(n+1)%3,(n+2)%3],node:o,material:a,restAlpha:Mn,shape:{kind:`square`,center:new F,u:r.clone(),v:i.clone(),halfSize:En/2},back:null}})}function Xn(e,t){let n=Wn(An,jn);return{axis:`xyz`,kind:`center`,index:-1,axes:[0,1,2],node:Kn(e,n),material:n,restAlpha:jn,shape:{kind:`sphere`,center:new F,radius:t},back:null}}function Zn(e){return U.map((t,n)=>{let r=Wn(0,1),i=()=>({kind:`arc`,u:new F,v:new F,radius:1,arc:Math.PI});return{axis:Fn[n],kind:`ring`,index:n,axes:[n],node:Kn(e.halfRing,r),material:r,restAlpha:1,shape:i(),back:{node:Kn(e.halfRing,Wn(0,Pn)),shape:i()}}})}function Qn(e){let t=Wn(0,Nn);return{axis:`view`,kind:`viewRing`,index:-1,axes:[],node:Kn(e.viewRing,t),material:t,restAlpha:Nn,shape:{kind:`arc`,u:new F,v:new F,radius:kn,arc:Math.PI*2},back:null}}function $n(e,t){let n=e.shape,r=nr(t,(e.index+1)%3)<0?-.33:Tn,i=nr(t,(e.index+2)%3)<0?-.33:Tn;n.center.copyFrom(n.u).multiplyScalar(r).addScaledVector(n.v,i),e.node.position.copyFrom(n.center)}function er(e,t){let n=e.shape,r=Math.abs(t.y)<.9?Ln:U[0];t.cross(r,G).normalize(),G.cross(t,W),tr(e.node,G,t,W),n.u.copyFrom(G),n.v.copyFrom(W)}function tr(e,t,n,r){zn.makeBasis(t,n,r),e.quaternion.copyFrom(Bn.setFromRotationMatrix(zn))}function nr(e,t){return t===0?e.x:t===1?e.y:e.z}const rr=1e-6,ir=new F,ar=new F,or=new F,sr=new F,cr=new F,lr=new F,ur=new F;let dr=0;function fr(e,t,n,r){return pr(e,t,n,r,!1)??pr(e,t,n,r,!0)}function pr(e,t,n,r,i){let a=null,o=n,s=1/0;for(let n=0;n<t.length;n++){let c=t[n],l=i?c.back?.shape:c.shape;if(!l||!c.node.visible)continue;let u=mr(e,l,ir);(u<o-rr||u<=o+rr&&dr<s)&&(a=c,o=u,s=dr,r.copyFrom(ir))}return a}function mr(e,t,n){switch(t.kind){case`segment`:return hr(e,t.start,t.end,n);case`square`:return gr(e,t.center,t.u,t.v,t.halfSize,n);case`sphere`:return _r(e,t.center,t.radius,n);case`arc`:return vr(e,t.u,t.v,t.radius,t.arc,n)}}function hr(e,t,n,r){let i=e.origin,a=e.direction,o=n.x-t.x,s=n.y-t.y,c=n.z-t.z,l=i.x-t.x,u=i.y-t.y,d=i.z-t.z,f=a.x*o+a.y*s+a.z*c,p=o*o+s*s+c*c,m=a.x*l+a.y*u+a.z*d,h=o*l+s*u+c*d,g=p-f*f,_=g>rr?(h-f*m)/g:0;_=Math.min(Math.max(_,0),1);let v=Math.max(0,_*f-m);return _=Math.min(Math.max((h+v*f)/p,0),1),r.set(t.x+_*o,t.y+_*s,t.z+_*c),dr=v,e.at(v,sr).distanceTo(r)}function gr(e,t,n,r,i,a){let o=n.cross(r,lr),s=o.dot(e.direction);if(Math.abs(s)<rr)return 1/0;let c=ur.copyFrom(t).subtract(e.origin).dot(o)/s;if(c<0)return 1/0;e.at(c,a),ur.copyFrom(a).subtract(t);let l=Math.max(0,Math.abs(ur.dot(n))-i),u=Math.max(0,Math.abs(ur.dot(r))-i);return dr=c,Math.hypot(l,u)}function _r(e,t,n,r){let i=Math.max(0,ur.copyFrom(t).subtract(e.origin).dot(e.direction));return e.at(i,r),dr=i,Math.max(0,r.distanceTo(t)-n)}function vr(e,t,n,r,i,a){let o=Math.max(1,Math.ceil(48*i/(Math.PI*2))),s=1/0,c=0;yr(t,n,r,0,ar);for(let l=1;l<=o;l++){yr(t,n,r,i*l/o,or);let u=hr(e,ar,or,cr);u<s&&(s=u,c=dr,a.copyFrom(cr)),ar.copyFrom(or)}return dr=c,s}function yr(e,t,n,r,i){let a=Math.cos(r)*n,o=Math.sin(r)*n;return i.set(e.x*a+t.x*o,e.y*a+t.y*o,e.z*a+t.z*o)}const br=[`x`,`y`,`z`],xr=[`mousedowncapture`,`touchstartcapture`],Sr=[`mouseupcapture`,`touchendcapture`,`pointertapcapture`,`clickcapture`,`tapcapture`],Cr=new de,wr=new j,K=new j,Tr=new M,Er=new M,Dr=new F,q=new F,Or=new F,kr=new F,Ar=new F,jr=new F,Mr=new u,Nr=new u;var Pr=class e extends s{static defaultOptions={target:null,mode:`translate`,space:`world`,size:100,fixedSize:!0,translationSnap:null,rotationSnap:null,scaleSnap:null,enabled:!0,autoUpdate:!0,colors:{x:0xff0000,y:65280,z:255,active:0xffff00}};view;root;target;mode;space;size=0;fixedSize;translationSnap;rotationSnap;scaleSnap;enabled;_autoUpdate=!1;_axis=null;_paintedMode=null;_colors={x:0,y:0,z:0,active:0};_handles;_center=new F;_rotation=new M;_scale=0;_unitPixels=0;_toCamera=new F;_world=new j;_worldInverse=new j;_grabPoint=new F;_dragPointerId=-1;_dragPointerType=``;_dragHandle=null;_dragMode=`translate`;_claimedEvent=null;_pressGlobal=new u;_dragPlane=new ce;_dragStart=new F;_dragAxes=[new F,new F,new F];_turnAxis=new F;_parentTurnAxis=new F;_startCenter=new F;_startPosition=new F;_startQuaternion=new M;_startScale=new F;_angle=0;_lastArm=new F;_turnAlongTangent=!1;_tangent=new u;_tangentRadius=0;constructor(t){super();let n={...e.defaultOptions,...b(t)};this.view=t.view,this.target=n.target,this.mode=n.mode,this.space=n.space,this.size=n.size,this.fixedSize=n.fixedSize,this.translationSnap=n.translationSnap,this.rotationSnap=n.rotationSnap,this.scaleSnap=n.scaleSnap,this.enabled=n.enabled,this.root=new T({label:`TransformGizmo`,visible:!1,eventMode:`none`,parent:this.view.root}),this._handles=new Vn(this.root),this.colors={...e.defaultOptions.colors,...t.colors};let r=this.view;r.on(`pointerdowncapture`,this._onPointerDown),r.on(`globalpointermove`,this._onPointerMove),r.on(`pointerupcapture`,this._onPointerUp),r.on(`pointerupoutside`,this._onPointerUp);for(let e of xr)r.on(e,this._onClaimedEvent);for(let e of Sr)r.on(e,this._onClaimedEvent);this.autoUpdate=n.autoUpdate,this.update()}get axis(){return this._axis}get colors(){return this._colors}set colors(e){Object.assign(this._colors,b(e)),this._paint()}get dragging(){return this._dragHandle!==null}get autoUpdate(){return this._autoUpdate}set autoUpdate(e){e!==this._autoUpdate&&(this._autoUpdate=e,e?_.shared.add(this._onTick,void 0,v.NORMAL):_.shared.remove(this._onTick))}update(){let e=this.target;this.root.visible=e!==null&&this._place(e)}cancel(){if(!this._dragHandle)return;let e=this.target,t=this._startPosition,n=this._startQuaternion,r=this._startScale;e&&!(e.position.equals(t)&&e.quaternion.equals(n)&&e.scale.equals(r))&&(e.position.copyFrom(t),e.quaternion.copyFrom(n),e.scale.copyFrom(r),this.emit(`change`)),this._stopDrag()}destroy(){this.autoUpdate=!1;let e=this.view;e.off(`pointerdowncapture`,this._onPointerDown),e.off(`globalpointermove`,this._onPointerMove),e.off(`pointerupcapture`,this._onPointerUp),e.off(`pointerupoutside`,this._onPointerUp);for(let t of xr)e.off(t,this._onClaimedEvent);for(let t of Sr)e.off(t,this._onClaimedEvent);this.root.destroy({children:!0,geometry:!0,material:!0}),this._handles=null,this.target=null,this._axis=null,this._dragHandle=null,this._claimedEvent=null,this._dragPointerId=-1,this.removeAllListeners()}_place(e){let t=this.view,n=this._center.copyFrom(e.position);e._origin!==null&&n.add(e._origin),e.parent&&e.parent.toGlobal(n,n),t.camera.getGlobalTransform(wr);let r=t.worldToScreen(n,Mr);if(!r)return!1;q.setFromMatrixColumn(wr,0).normalize().add(n);let i=t.worldToScreen(q,Nr),a=Math.hypot(i.x-r.x,i.y-r.y);if(!(a>0))return!1;let o=this.mode;if(this._scale=this.fixedSize?this.size/a:this.size,this._unitPixels=this._scale*a,t.camera.mode===`perspective`){let e=wr.elements;this._toCamera.set(e[12]-n.x,e[13]-n.y,e[14]-n.z).normalize()}else this._toCamera.setFromMatrixColumn(wr,2).normalize();return this.space===`local`||o===`scale`?e.getGlobalTransform(K).decompose(q,this._rotation,jr):this._rotation.identity(),this._world.compose(n,this._rotation,jr.set(this._scale)),this._worldInverse.getInverse(this._world),this._placeRoot(),this._toCamera.applyQuaternion(Tr.copyFrom(this._rotation).inverse(),Dr),this._handles.pose(o,Dr),o!==this._paintedMode&&this._paint(),!0}_placeRoot(){let e=this.root,t=e.parent;t?t.getGlobalTransform(K).getInverse(K).multiply(this._world):K.copyFrom(this._world),K.decompose(q,Er,jr),e.position.copyFrom(q),e.quaternion.copyFrom(Er),e.scale.copyFrom(jr)}_pick(e){return this.update(),this.root.visible?fr(this.view.screenToRay(e,Cr).applyMatrix4(this._worldInverse),this._handles.handlesFor(this.mode),8/this._unitPixels,this._grabPoint):null}_setAxis(e){e!==this._axis&&(this._axis=e,this._paint())}_paint(){this._paintedMode=this.mode,this._handles.paint(this.mode,this._axis,this._colors)}_claim(e){this._claimedEvent=e.nativeEvent,e.stopPropagation()}_onTick=()=>{this.update()};_onPointerDown=e=>{if(this._dragPointerId!==-1){if(!e.isPrimary||e.pointerType!==this._dragPointerType)return;this._endDrag()}if(!this.enabled||e.button!==0)return;let t=this._pick(e.global);t&&this._startDrag(t,e)&&this._claim(e)};_onClaimedEvent=e=>{e.nativeEvent===this._claimedEvent&&e.stopPropagation()};_onPointerMove=e=>{if(e.pointerId===this._dragPointerId){this._dragHandle&&this._drag(e.global);return}if(this._dragPointerId!==-1||e.pointerType===`touch`)return;let t=this.enabled&&e.buttons===0&&e.target===this.view;this._setAxis(t?this._pick(e.global)?.axis??null:null)};_onPointerUp=e=>{e.pointerId===this._dragPointerId&&(this._claim(e),this._endDrag())};_endDrag(){this._dragPointerId=-1,this._stopDrag()}_stopDrag(){this._dragHandle&&(this._dragHandle=null,this.emit(`end`),this._dragPointerType===`touch`&&this._setAxis(null))}_startDrag(e,t){let n=this.target,r=this._center,i=this._toCamera,a=this._dragAxes;K.makeRotationFromQuaternion(this._rotation);for(let e=0;e<3;e++)a[e].setFromMatrixColumn(K,e);switch(this._turnAlongTangent=!1,e.kind){case`axis`:{let t=a[e.index];q.copyFrom(t).multiplyScalar(-i.dot(t)).add(i).normalize();break}case`plane`:q.copyFrom(a[e.index]);break;case`center`:q.copyFrom(i);break;case`ring`:this._turnAxis.copyFrom(a[e.index]),q.copyFrom(this._turnAxis),this._turnAlongTangent=Math.abs(this._turnAxis.dot(i))<.2;break;case`viewRing`:this._turnAxis.copyFrom(i),q.copyFrom(i)}if(this._turnAlongTangent){if(!this._measureTangent())return!1}else{if(this._dragPlane.setFromNormalAndCoplanarPoint(q,r),!this.view.screenToWorld(t.global,this._dragPlane,this._dragStart))return!1;this._lastArm.copyFrom(this._dragStart).subtract(r)}if(n.updateLocalTransform(),this._startCenter.copyFrom(r),this._startPosition.copyFrom(n.position),this._startQuaternion.copyFrom(n.quaternion),this._startScale.copyFrom(n.scale),this._parentTurnAxis.copyFrom(this._turnAxis),n.parent){let e=n.parent.getGlobalTransform(K);e.determinant()<0&&this._parentTurnAxis.negate(),this._parentTurnAxis.transformDirection(e.getInverse(e))}return this._pressGlobal.copyFrom(t.global),this._angle=0,this._dragPointerId=t.pointerId,this._dragPointerType=t.pointerType,this._dragHandle=e,this._dragMode=this.mode,this._setAxis(e.axis),this.emit(`start`),!0}_measureTangent(){let e=this._center,t=Or.copyFrom(this._grabPoint).applyAffineMatrix4(this._world),n=this._turnAxis.cross(kr.copyFrom(t).subtract(e),Ar).normalize(),r=this.view.worldToScreen(t,Mr),i=this.view.worldToScreen(t.addScaledVector(n,this._scale),Nr);if(!r||!i)return!1;let a=i.x-r.x,o=i.y-r.y,s=Math.hypot(a,o);return s>0&&(this._tangent.set(a/s,o/s),this._tangentRadius=s,!0)}_drag(e){let t=this.target;if(t)switch(this._dragMode){case`translate`:this._translate(t,e);break;case`rotate`:this._rotate(t,e);break;case`scale`:this._resize(t,e)}}_translate(e,t){if(!this.view.screenToWorld(t,this._dragPlane,Or))return;let n=this._dragHandle,r=Or.subtract(this._dragStart);if(n.kind===`axis`){let e=this._dragAxes[n.index],t=r.dot(e);r.copyFrom(e).multiplyScalar(t)}let i=Ar.copyFrom(this._startCenter).add(r),a=this.translationSnap;if(a)for(let e of n.axes){let t=this._dragAxes[e],n=i.dot(t);i.addScaledVector(t,Math.round(n/a)*a-n)}e.parent&&e.parent.toLocal(i,void 0,i),e._origin!==null&&i.subtract(e._origin),e.position.equals(i)||(e.position.copyFrom(i),this.emit(`change`))}_rotate(e,t){let n;if(this._turnAlongTangent){let e=t.x-this._pressGlobal.x,r=t.y-this._pressGlobal.y;n=(e*this._tangent.x+r*this._tangent.y)/this._tangentRadius}else{if(!this.view.screenToWorld(t,this._dragPlane,Or))return;let e=Or.subtract(this._startCenter),r=this._lastArm;this._angle+=Math.atan2(kr.copyFrom(r).cross(e).dot(this._turnAxis),r.dot(e)),r.copyFrom(e),n=this._angle}let r=this.rotationSnap;r&&(n=Math.round(n/r)*r),Er.setFromAxisAngle(this._parentTurnAxis,n).multiply(this._startQuaternion),e.quaternion.equals(Er)||(e.quaternion=Er,this.emit(`change`))}_resize(e,t){let n=this._dragHandle,r;if(n.kind===`center`)r=2**((t.x-this._pressGlobal.x-(t.y-this._pressGlobal.y))/this._unitPixels);else{if(!this.view.screenToWorld(t,this._dragPlane,Or))return;let e=Or.subtract(this._startCenter),i=kr.copyFrom(this._dragStart).subtract(this._startCenter);if(n.kind===`axis`){let t=this._dragAxes[n.index];r=e.dot(t)/i.dot(t)}else r=Math.sign(e.dot(i))*e.magnitude()/i.magnitude();if(!Number.isFinite(r))return}let i=Ar.copyFrom(this._startScale),a=this.scaleSnap;for(let e of n.axes){let t=br[e],n=i[t]*r;i[t]=a?Math.round(n/a)*a||a:n}e.scale.equals(i)||(e.scale.copyFrom(i),this.emit(`change`))}};const Fr=4096;function Ir(e,t,n){let r=Math.max(1,Math.round(e/4)),i=e/r,a=Math.max(1,Math.round(t*i*i)),o=Math.ceil(a/32),s=r*r;return{patchesPerSide:r,patchCount:s,patchSize:i,bladesPerPatch:a,bladesPerChunk:o,chunksPerPatch:Math.ceil(a/o),bladeCount:s*a,firstPatchX:(i-e)/2,firstPatchZ:(i-e)/2,bladeHeight:n}}function Lr(e){let{patchesPerSide:t,patchSize:n,bladesPerPatch:r,bladeHeight:i}=e,a=Math.ceil(e.bladeCount/Fr)*Fr,o=new Float32Array(a*4),s=49723857,c=()=>{s=s+0x6d2b79f5|0;let e=Math.imul(s^s>>>15,1|s);return e=e+Math.imul(e^e>>>7,61|e)^e,((e^e>>>14)>>>0)/4294967296};for(let a=0,s=0;a<e.patchCount;a++){let l=e.firstPatchX+(a%t-.5)*n,u=e.firstPatchZ+(Math.floor(a/t)-.5)*n;for(let e=0;e<r;e++,s+=4)o[s]=l+c()*n,o[s+1]=u+c()*n,o[s+2]=c()*Math.PI*2,o[s+3]=i*(.7+.30000000000000004*c())}return o}function Rr(e){let t=/* @__PURE__ */ new Float32Array(30),n=/* @__PURE__ */ new Float32Array(20),r=/* @__PURE__ */ new Uint16Array(24);for(let r=0;r<=4;r++){let i=r/4,a=e/2*(1-.65*i),o=r*6,s=r*4;t.set([-a,i,0,a,i,0],o),n.set([0,1-i,1,1-i],s)}for(let e=0;e<4;e++){let t=e*2;r.set([t,t+1,t+2,t+1,t+3,t+2],e*6)}return new c({attributes:{aPosition:{buffer:t,format:`float32x3`},aUV:{buffer:n,format:`float32x2`}},indexBuffer:r})}const zr=256,Br=.25,Vr=.5,Hr=1.5,Ur=2.5/2,Wr=1.5,Gr=`
const GRASS_LEAN: f32 = ${Br.toFixed(3)};
const GRASS_GUST: f32 = ${Vr.toFixed(3)};
const GRASS_NORMAL_RISE: f32 = ${Wr.toFixed(3)};
const GRASS_FADE_END: f32 = ${Hr.toFixed(3)};
const GRASS_COVERAGE: f32 = ${Ur.toFixed(3)};
const GRASS_CULL_EYE: u32 = 6u;

fn grassSway(blade: vec4<f32>, facing: vec2<f32>) -> vec2<f32> {
  let wind = pipe.uGrassWind;
  let gust = 1.0 + GRASS_GUST * sin(wind.w * 1.9 + dot(blade.xy, wind.xy) * 0.4 + blade.z * 0.3);
  return wind.xy * (wind.z * gust) + facing * GRASS_LEAN;
}

fn grassThin(root: vec2<f32>, rank: f32, eye: vec3<f32>) -> vec2<f32> {
  let thinDistance = pipe.uGrassLayout.w;
  let toEye = distance(eye, vec3<f32>(root.x, 0.0, root.y));
  let cutoff = thinDistance / rank;
  let keep = select(0.0, 1.0 - smoothstep(cutoff, cutoff * GRASS_FADE_END, toEye), rank < 1.0);
  return vec2<f32>(keep * max(1.0, toEye / (thinDistance * GRASS_COVERAGE)), keep);
}
`,Kr=`
const float GRASS_LEAN = ${Br.toFixed(3)};
const float GRASS_GUST = ${Vr.toFixed(3)};
const float GRASS_NORMAL_RISE = ${Wr.toFixed(3)};
const float GRASS_FADE_END = ${Hr.toFixed(3)};
const float GRASS_COVERAGE = ${Ur.toFixed(3)};
const int GRASS_BLADE_TEXTURE_WIDTH = ${Fr};
const int GRASS_CHUNK_TEXTURE_WIDTH = 256;

vec2 grassSway(vec4 blade, vec2 facing) {
  float gust = 1.0 + GRASS_GUST * sin(uGrassWind.w * 1.9 + dot(blade.xy, uGrassWind.xy) * 0.4 + blade.z * 0.3);
  return uGrassWind.xy * (uGrassWind.z * gust) + facing * GRASS_LEAN;
}

vec2 grassThin(vec2 root, float rank, vec3 eye) {
  float toEye = distance(eye, vec3(root.x, 0.0, root.y));
  float cutoff = uGrassLayout.w / rank;
  float keep = rank < 1.0 ? 1.0 - smoothstep(cutoff, cutoff * GRASS_FADE_END, toEye) : 0.0;
  return vec2(keep * max(1.0, toEye / (uGrassLayout.w * GRASS_COVERAGE)), keep);
}
`,qr={uGrassWind:`vec4<f32>`,uGrassLayout:`vec4<f32>`},Jr={name:`grassPipe`,attributes:{aPosition:`float32x3`},bindings:{pipe:{...qr,uGrassBlades:{type:`storage<vec4<f32>>`,visibility:`vertex`},uGrassVisibleChunks:{type:`storage<u32>`,visibility:`vertex`},uGrassCull:{type:`storage<vec4<f32>>`,visibility:`vertex`}}},gpu:{vertex:{header:Gr,fetch:`let bladesPerPatch = u32(pipe.uGrassLayout.x);
  let bladesPerChunk = u32(pipe.uGrassLayout.y);
  let chunksPerPatch = u32(pipe.uGrassLayout.z);
  let chunk = uGrassVisibleChunks[instanceIndex / bladesPerChunk];
  let bladeInPatch = (chunk % chunksPerPatch) * bladesPerChunk + instanceIndex % bladesPerChunk;
  let blade = uGrassBlades[(chunk / chunksPerPatch) * bladesPerPatch + min(bladeInPatch, bladesPerPatch - 1u)];
  let size = grassThin(blade.xy, (f32(bladeInPatch) + 0.5) / pipe.uGrassLayout.x, uGrassCull[GRASS_CULL_EYE].xyz);
  let height = blade.w * size.y;
  let facing = vec2<f32>(sin(blade.z), cos(blade.z));
  let sway = grassSway(blade, facing);
  let rise = input.aPosition.y;
  let shorten = inverseSqrt(1.0 + dot(sway, sway) * rise * rise);
  let lean = sway * (rise * rise * height * shorten);
  let across = input.aPosition.x * size.x;

  position = vec4<f32>(
    facing.y * across + lean.x,
    rise * height * shorten,
    -facing.x * across + lean.y,
    1.0
  );
  let bentFace = vec3<f32>(facing.x, -2.0 * rise * dot(facing, sway), facing.y);
  let toCamera = camera.uCameraPosition.xyz - vec3<f32>(blade.x + position.x, position.y, blade.y + position.z);
  let cameraSide = select(-1.0, 1.0, dot(bentFace, toCamera) >= 0.0);
  normal = normalize(vec3<f32>(facing.x, cameraSide * GRASS_NORMAL_RISE, facing.y));
  modelMatrix[3] = vec4<f32>(blade.x, 0.0, blade.y, 1.0);`}}},Yr={name:`grassPipeGl`,attributes:{aPosition:`float32x3`},bindings:{pipe:{...qr,uGrassEye:`vec4<f32>`,uGrassBlades:`texture_2d<f32>`,uGrassVisibleChunks:`texture_2d<u32>`}},gl:{vertex:{header:Kr,fetch:`int bladesPerPatch = int(uGrassLayout.x);
  int bladesPerChunk = int(uGrassLayout.y);
  int chunksPerPatch = int(uGrassLayout.z);
  int visibleSlot = gl_InstanceID / bladesPerChunk;
  ivec2 chunkTexel = ivec2(visibleSlot % GRASS_CHUNK_TEXTURE_WIDTH, visibleSlot / GRASS_CHUNK_TEXTURE_WIDTH);
  int chunk = int(texelFetch(uGrassVisibleChunks, chunkTexel, 0).r);
  int bladeInPatch = (chunk % chunksPerPatch) * bladesPerChunk + gl_InstanceID % bladesPerChunk;
  int bladeIndex = (chunk / chunksPerPatch) * bladesPerPatch + min(bladeInPatch, bladesPerPatch - 1);
  ivec2 bladeTexel = ivec2(bladeIndex % GRASS_BLADE_TEXTURE_WIDTH, bladeIndex / GRASS_BLADE_TEXTURE_WIDTH);
  vec4 blade = texelFetch(uGrassBlades, bladeTexel, 0);
  vec2 size = grassThin(blade.xy, (float(bladeInPatch) + 0.5) / uGrassLayout.x, uGrassEye.xyz);
  float height = blade.w * size.y;
  vec2 facing = vec2(sin(blade.z), cos(blade.z));
  vec2 sway = grassSway(blade, facing);
  float rise = aPosition.y;
  float shorten = inversesqrt(1.0 + dot(sway, sway) * rise * rise);
  vec2 lean = sway * (rise * rise * height * shorten);
  float across = aPosition.x * size.x;

  position = vec4(
    facing.y * across + lean.x,
    rise * height * shorten,
    -facing.x * across + lean.y,
    1.0
  );
  vec3 bentFace = vec3(facing.x, -2.0 * rise * dot(facing, sway), facing.y);
  vec3 toCamera = uCameraPosition.xyz - vec3(blade.x + position.x, position.y, blade.y + position.z);
  float cameraSide = dot(bentFace, toCamera) >= 0.0 ? 1.0 : -1.0;
  normal = normalize(vec3(facing.x, cameraSide * GRASS_NORMAL_RISE, facing.y));
  modelMatrix[3] = vec4(blade.x, 0.0, blade.y, 1.0);`}}},Xr=[Jr],Zr=[Yr],Qr={uv:`float32x2`},J={geometry:null,shader:null,state:null,instanceCount:0};var $r=class{bits=Zr;_renderer;_field;_geometry;_bladeTexture;_chunkTexture;_visible;_eye;_bindGroup;constructor(t,r,i,a,o){let s=Math.ceil(r.patchCount*r.chunksPerPatch/256);this._renderer=t,this._field=r,this._geometry=o,this._visible=new Uint32Array(256*s),this._bladeTexture=new g({source:new n({resource:i,width:Fr,height:i.length/4/Fr,format:`rgba32float`,scaleMode:`nearest`,alphaMode:`no-premultiply-alpha`,label:`grass_blades`})}),this._chunkTexture=new g({source:new n({resource:this._visible,width:256,height:s,format:`r32uint`,scaleMode:`nearest`,alphaMode:`no-premultiply-alpha`,label:`grass_visible_chunks`})}),this._eye=new y({uGrassEye:{value:/* @__PURE__ */ new Float32Array(4),type:`vec4<f32>`}}),this._bindGroup=new e({pipe:a,uGrassBlades:this._bladeTexture.source,uGrassVisibleChunks:this._chunkTexture.source,grassEye:this._eye})}draw(e,t,n,r){let i=this._cull(e.cullFrustum.planesData,t);if(i===0)return!1;let a=this._eye.uniforms.uGrassEye;return a[0]=t.eyeX,a[1]=t.eyeY,a[2]=t.eyeZ,this._eye.update(),this._chunkTexture.source.update(),n.groups[2]=this._bindGroup,J.geometry=this._geometry,J.shader=n,J.state=r,J.instanceCount=i*this._field.bladesPerChunk,this._renderer.encoder.draw(J),J.geometry=null,J.shader=null,J.state=null,!0}destroy(){this._bindGroup.destroy(),this._bladeTexture.destroy(!0),this._chunkTexture.destroy(!0)}_cull(e,t){let n=this._field,r=this._visible,i=n.patchesPerSide,{bladesPerPatch:a,bladesPerChunk:o,chunksPerPatch:s}=n,c=t.patchRadius,l=t.drawDistance+c,u=t.thinDistance*Hr,d=n.bladeHeight/2,f=0;for(let p=0;p<n.patchCount;p++){let m=n.firstPatchX+p%i*n.patchSize,h=n.firstPatchZ+Math.floor(p/i)*n.patchSize,g=!0;for(let t=0;t<24&&g;t+=4)g=e[t]*m+e[t+1]*d+e[t+2]*h+e[t+3]>=-c;if(!g)continue;let _=m-t.eyeX,v=d-t.eyeY,y=h-t.eyeZ,b=Math.sqrt(_*_+v*v+y*y);if(b>l)continue;let x=Math.min(1,u/Math.max(b-c,1e-4)),S=Math.min(s,Math.ceil(a*x/o));for(let e=0;e<S;e++)r[f++]=p*s+e}return f}};const ei=160;var ti=class{args;visibleChunks;cullUniforms;bindGroup;_computeBindGroup=null;_computeCull=null;_computeArgs=null;_computeVisible=null;constructor(n,i,a,o){this.args=new t({data:new Uint32Array([o,0,0,0,0]),usage:r.STORAGE|r.INDIRECT|r.COPY_DST,label:`grass_draw_args`}),this.visibleChunks=new t({size:a*4,usage:r.STORAGE|r.COPY_DST,label:`grass_visible_chunks`}),this.cullUniforms=new t({size:160,usage:r.UNIFORM|r.STORAGE|r.COPY_DST,label:`grass_cull`}),this.bindGroup=new e({pipe:n,uGrassBlades:i,uGrassVisibleChunks:this.visibleChunks,uGrassCull:this.cullUniforms})}computeBindGroup(e,t){let n=e.buffer.getGPUBuffer(this.cullUniforms),r=e.buffer.getGPUBuffer(this.args),i=e.buffer.getGPUBuffer(this.visibleChunks);return this._computeBindGroup&&n===this._computeCull&&r===this._computeArgs&&i===this._computeVisible||(this._computeCull=n,this._computeArgs=r,this._computeVisible=i,this._computeBindGroup=e.gpu.device.createBindGroup({layout:t,entries:[{binding:0,resource:{buffer:n}},{binding:1,resource:{buffer:r}},{binding:2,resource:{buffer:i}}],label:`grass_cull`})),this._computeBindGroup}destroy(){this.bindGroup.destroy(),this.args.destroy(),this.visibleChunks.destroy(),this.cullUniforms.destroy(),this._computeBindGroup=null,this._computeCull=null,this._computeArgs=null,this._computeVisible=null}};const ni=`
struct GrassDrawArgs {
  indexCount: u32,
  instanceCount: atomic<u32>,
  firstIndex: u32,
  baseVertex: u32,
  firstInstance: u32,
};

struct GrassCull {
  planes: array<vec4<f32>, 6>,
  eye: vec4<f32>,
  origin: vec4<f32>,
  distances: vec4<f32>,
  grid: vec4<u32>,
};

@group(0) @binding(0) var<uniform> cull: GrassCull;
@group(0) @binding(1) var<storage, read_write> drawArgs: GrassDrawArgs;
@group(0) @binding(2) var<storage, read_write> visibleChunks: array<u32>;

const GRASS_FADE_END: f32 = ${Hr.toFixed(3)};

@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id: vec3<u32>) {
  let patchIndex = id.x;
  if (patchIndex >= cull.grid.z) { return; }

  let side = cull.grid.x;
  let centre = vec3<f32>(
    cull.origin.x + f32(patchIndex % side) * cull.origin.w,
    cull.origin.y,
    cull.origin.z + f32(patchIndex / side) * cull.origin.w
  );
  let radius = cull.distances.x;

  for (var p = 0u; p < 6u; p = p + 1u) {
    let plane = cull.planes[p];
    if (dot(plane.xyz, centre) + plane.w < -radius) { return; }
  }
  let toEye = distance(centre, cull.eye.xyz);
  if (toEye > cull.eye.w + radius) { return; }

  let bladesPerPatch = cull.grid.y;
  let bladesPerChunk = cull.grid.w;
  let chunksPerPatch = (bladesPerPatch + bladesPerChunk - 1u) / bladesPerChunk;
  let share = min(1.0, cull.distances.y * GRASS_FADE_END / max(toEye - radius, 1e-4));
  let chunks = min(chunksPerPatch, u32(ceil(f32(bladesPerPatch) * share / f32(bladesPerChunk))));
  let first = atomicAdd(&drawArgs.instanceCount, chunks * bladesPerChunk) / bladesPerChunk;

  for (var c = 0u; c < chunks; c = c + 1u) {
    visibleChunks[first + c] = patchIndex * chunksPerPatch + c;
  }
}
`,ri=/* @__PURE__ */ new Uint32Array(1),ii=[],Y={geometry:null,shader:null,state:null,indirectBuffer:null,indirectOffset:0};var ai=class{bits=Xr;_renderer;_field;_uniforms;_geometry;_blades;_indexCount=0;_culls=Object.create(null);_pipeline=null;_layout=null;_cullData=/* @__PURE__ */ new Float32Array(40);_cullGrid=new Uint32Array(this._cullData.buffer,144,4);constructor(e,n,i,a,o,s){this._renderer=e,this._field=n,this._uniforms=a,this._geometry=o,this._blades=new t({data:i,usage:r.STORAGE|r.COPY_DST,label:`grass_blades`}),this._indexCount=s,this._cullGrid.set([n.patchesPerSide,n.bladesPerPatch,n.patchCount,n.bladesPerChunk])}prepare(e,t){let n=this._field,r=this._culls[e.passUid]??=new ti(this._uniforms,this._blades,n.patchCount*n.chunksPerPatch,this._indexCount),i=this._renderer,a=i.gpu.device,o=this._cullData;o.set(e.cullFrustum.planesData),o[24]=t.eyeX,o[25]=t.eyeY,o[26]=t.eyeZ,o[27]=t.drawDistance,o[28]=n.firstPatchX,o[29]=n.bladeHeight/2,o[30]=n.firstPatchZ,o[31]=n.patchSize,o[32]=t.patchRadius,o[33]=t.thinDistance,a.queue.writeBuffer(i.buffer.getGPUBuffer(r.cullUniforms),0,o),a.queue.writeBuffer(i.buffer.getGPUBuffer(r.args),4,ri),this._pipeline||this._buildPipeline(a);let s=this._pipeline,c=a.createCommandEncoder({label:`grass_cull`}),l=c.beginComputePass();l.setPipeline(s),l.setBindGroup(0,r.computeBindGroup(i,this._layout)),l.dispatchWorkgroups(Math.ceil(n.patchCount/64)),l.end(),ii[0]=c.finish(),a.queue.submit(ii),ii[0]=null}draw(e,t,n){let r=this._culls[e.passUid];if(!r)return;let i=this._renderer;t.groups[2]=r.bindGroup,Y.geometry=this._geometry,Y.shader=t,Y.state=n,Y.indirectBuffer=i.buffer.getGPUBuffer(r.args),i.encoder.drawIndirect(Y),Y.geometry=null,Y.shader=null,Y.state=null,Y.indirectBuffer=null}releasePass(e){this._culls[e]?.destroy(),delete this._culls[e]}destroy(){for(let e in this._culls)this._culls[e].destroy();this._culls=null,this._blades.destroy(),this._pipeline=null,this._layout=null}_buildPipeline(e){let t=e.createComputePipeline({layout:`auto`,compute:{module:e.createShaderModule({code:ni,label:`grass_cull`}),entryPoint:`main`},label:`grass_cull`});this._pipeline=t,this._layout=t.getBindGroupLayout(0)}},oi=class e{static defaultOptions={size:20,density:30,bladeHeight:.6,bladeWidth:.06,drawDistance:60,thinDistance:10,castShadow:!1};material;wind;drawDistance=0;thinDistance=0;time=0;castShadow;modes=0;_field;_blades;_geometry;_indexCount=0;_bladeWidth=0;_uniforms;_shadowState;_bounds;_cull={eyeX:0,eyeY:0,eyeZ:0,drawDistance:0,thinDistance:0,patchRadius:0};_gpu=null;_gl=null;_shaders={};_drawCallCount=0;constructor(t){let{material:n,size:r,density:i,bladeHeight:a,bladeWidth:o,drawDistance:s,thinDistance:c,castShadow:l}={...e.defaultOptions,...b(t)};if(n.alphaMode===`blend`)throw Error(`[GrassPipe] The material's alphaMode is 'blend', which grass can't draw: its blades aren't sorted back to front. Use 'mask' to cut a blade's shape from its texture.`);this.material=n,this.wind=t.wind??{direction:[1,0,0],strength:.3},this.drawDistance=s,this.thinDistance=c,this.castShadow=l,this.modes=l?O.SHADED|O.DEPTH:O.SHADED,this._field=Ir(r,i,a),this._blades=Lr(this._field),this._geometry=Rr(o),this._indexCount=this._geometry.indexBuffer.data.length,this._bladeWidth=o,this._uniforms=new y({uGrassWind:{value:/* @__PURE__ */ new Float32Array(4),type:`vec4<f32>`},uGrassLayout:{value:new Float32Array([this._field.bladesPerPatch,this._field.bladesPerChunk,this._field.chunksPerPatch,0]),type:`vec4<f32>`}}),this._shadowState=ze(),this._shadowState.culling=!1,this._shadowState.depthMask=!0,this._bounds=new w().set({x:-r/2-a,y:0,z:-r/2-a},{x:r/2+a,y:a,z:r/2+a})}get bladeCount(){return this._field.bladeCount}init(e){let t=this._blades;this.material.users.add(this),e.material3d.materialStoreBuffer.register(this.material),e.type===p.WEBGPU?this._gpu=new ai(e,this._field,t,this._uniforms,this._geometry,this._indexCount):this._gl=new $r(e,this._field,t,this._uniforms,this._geometry)}update(){let e=this.wind.direction,t=Math.hypot(e[0],e[2])||1,n=this._uniforms.uniforms.uGrassWind;n[0]=e[0]/t,n[1]=e[2]/t,n[2]=this.wind.strength,n[3]=this.time,this._uniforms.uniforms.uGrassLayout[3]=this._clampedThinDistance(),this._uniforms.update(),this._drawCallCount=0}hasDraws(e){return e===N.OPAQUE||this.castShadow&&e===N.SHADOW}prepare(e,t){this._gpu&&this.hasDraws(e.passBit)&&this._gpu.prepare(e,this._fillCull(e,t))}draw(e,t){if(!this.hasDraws(e.passBit))return;let n=t.renderer.material3d,r=t.view3d,i=this._shaders[e.passBit]??=n.compilePassShader(this.material,r.passByBit[e.passBit],r,this._gpu?this._gpu.bits:this._gl.bits,{inputs:Qr}).shader,a=e.passBit===N.SHADOW?this._shadowState:this.material.state;n.bindMaterial(i,this.material),i.groups[0]=t.globalBindGroup,i.groups[1]=e.cameraData.bindGroup,this._gpu?(this._gpu.draw(e,i,a),this._drawCallCount++):this._gl.draw(e,this._fillCull(e,t),i,a)&&this._drawCallCount++}releasePass(e){this._gpu?.releasePass(e)}drawCallCount(){return this._drawCallCount}onMaterialShaderChanged(){this.onShaderSettingsChanged()}onMaterialPassesChanged(){}onShaderSettingsChanged(){this._shaders={}}renderableCount(e){return+(e===N.SHADOW)}renderableBounds(e,t){e===N.SHADOW&&t.union(this._bounds)}unload(){this.material.users.delete(this),this._shaders={},this._gpu?.destroy(),this._gl?.destroy(),this._gpu=null,this._gl=null,this._geometry.unload(),this._uniforms.buffer?.unload()}destroy(){this._blades&&=(this.unload(),this._geometry.destroy(!0),this._uniforms.buffer?.destroy(),null)}_clampedThinDistance(){return Math.min(Math.max(this.thinDistance,.001),1e9)}_fillCull(e,t){let n=this._cull,r=this._field;if(e.mode===O.DEPTH){let e=t.view3d.camera.worldTransform.elements;n.eyeX=e[12],n.eyeY=e[13],n.eyeZ=e[14]}else{let t=e.cameraData.position;n.eyeX=t.x,n.eyeY=t.y,n.eyeZ=t.z}let i=this._clampedThinDistance(),a=Math.max(1,this.drawDistance/(i*Ur)),o=r.bladeHeight*(Br+this.wind.strength*1.5)+this._bladeWidth/2*a,s=r.patchSize/2+o,c=r.bladeHeight/2;return n.drawDistance=this.drawDistance,n.thinDistance=i,n.patchRadius=Math.sqrt(2*s*s+c*c),n}};const si={name:`dissolve`,level:`cutout`,interStage:{vDissolvePos:`vec3<f32>`},bindings:{material:{dissolveEdgeColor:`vec3<f32>`,dissolve:`f32`,dissolveHoleSize:`f32`}},gpu:{header:`
const DISSOLVE_HOLE_SIZE: f32 = 0.25;
const DISSOLVE_EDGE: f32 = 0.05;

fn dissolveHash(cell: vec3<f32>) -> f32 {
  var p = fract(cell * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}

fn dissolveNoise(p: vec3<f32>) -> f32 {
  let i = floor(p);
  let f = fract(p);
  let u = f * f * (3.0 - 2.0 * f);
  let x00 = mix(dissolveHash(i), dissolveHash(i + vec3<f32>(1.0, 0.0, 0.0)), u.x);
  let x10 = mix(dissolveHash(i + vec3<f32>(0.0, 1.0, 0.0)), dissolveHash(i + vec3<f32>(1.0, 1.0, 0.0)), u.x);
  let x01 = mix(dissolveHash(i + vec3<f32>(0.0, 0.0, 1.0)), dissolveHash(i + vec3<f32>(1.0, 0.0, 1.0)), u.x);
  let x11 = mix(dissolveHash(i + vec3<f32>(0.0, 1.0, 1.0)), dissolveHash(i + vec3<f32>(1.0, 1.0, 1.0)), u.x);
  return mix(mix(x00, x10, u.y), mix(x01, x11, u.y), u.z);
}
`,vertex:{end:`output.vDissolvePos = vec3<f32>(input.aPosition.xyz);`},fragment:{material:`
  let dissolveHoleSize = select(DISSOLVE_HOLE_SIZE, material.dissolveHoleSize, material.dissolveHoleSize > 0.0);
  let dissolveN = dissolveNoise(input.vDissolvePos / dissolveHoleSize);
  if (dissolveN < material.dissolve) {
    discard;
  }
  let dissolveGlow = material.dissolveEdgeColor
    * (1.0 - smoothstep(0.0, DISSOLVE_EDGE, dissolveN - material.dissolve))
    * step(0.001, material.dissolve);
`,end:`
  let dissolveEdgeOut = inputTint(
    vec4<f32>(dissolveGlow, 1.0),
    vec4<f32>(pow(dissolveGlow, vec3<f32>(1.0 / 2.2)), 1.0)
  ).rgb;
  finalColor += dissolveEdgeOut * inputExposure(global.uExposure, global.uDisplayExposure);
`}},gl:{vertex:{end:`vDissolvePos = vec3(aPosition.xyz);`},fragment:{header:`
#define DISSOLVE_HOLE_SIZE 0.25
#define DISSOLVE_EDGE 0.05

float dissolveHash(vec3 cell) {
  vec3 p = fract(cell * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}

float dissolveNoise(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  vec3 u = f * f * (3.0 - 2.0 * f);
  float x00 = mix(dissolveHash(i), dissolveHash(i + vec3(1.0, 0.0, 0.0)), u.x);
  float x10 = mix(dissolveHash(i + vec3(0.0, 1.0, 0.0)), dissolveHash(i + vec3(1.0, 1.0, 0.0)), u.x);
  float x01 = mix(dissolveHash(i + vec3(0.0, 0.0, 1.0)), dissolveHash(i + vec3(1.0, 0.0, 1.0)), u.x);
  float x11 = mix(dissolveHash(i + vec3(0.0, 1.0, 1.0)), dissolveHash(i + vec3(1.0, 1.0, 1.0)), u.x);
  return mix(mix(x00, x10, u.y), mix(x01, x11, u.y), u.z);
}
`,material:`
  float dissolveHoleSize = material.dissolveHoleSize > 0.0 ? material.dissolveHoleSize : DISSOLVE_HOLE_SIZE;
  float dissolveN = dissolveNoise(vDissolvePos / dissolveHoleSize);
  if (dissolveN < material.dissolve) discard;
  vec3 dissolveGlow = material.dissolveEdgeColor
    * (1.0 - smoothstep(0.0, DISSOLVE_EDGE, dissolveN - material.dissolve))
    * step(0.001, material.dissolve);
`,end:`
  vec3 dissolveEdgeOut = inputTint(
    vec4(dissolveGlow, 1.0),
    vec4(pow(dissolveGlow, vec3(1.0 / 2.2)), 1.0)
  ).rgb;
  finalColor += dissolveEdgeOut * inputExposure(uExposure, uDisplayExposure);
`}}},ci={name:`gloss`,gpu:{header:`
const GLOSS_F0: f32 = 0.08;
const GLOSS_ROUGHNESS: f32 = 0.06;
const GLOSS_INTENSITY: f32 = 0.7;
`,fragment:{lobePostLighting:`
  let glossNdotV = max(dot(normal, viewDir), 0.0);
  let glossFresnel = GLOSS_F0 + (1.0 - GLOSS_F0) * pow(1.0 - glossNdotV, 5.0);
  let glossRefl = sampleEnvironment(reflect(-viewDir, normal), GLOSS_ROUGHNESS);
  finalColor += glossRefl * (glossFresnel * GLOSS_INTENSITY);
`}},gl:{fragment:{header:`
#define GLOSS_F0 0.08
#define GLOSS_ROUGHNESS 0.06
#define GLOSS_INTENSITY 0.7
`,lobePostLighting:`
  float glossNdotV = max(dot(normal, viewDir), 0.0);
  float glossFresnel = GLOSS_F0 + (1.0 - GLOSS_F0) * pow(1.0 - glossNdotV, 5.0);
  vec3 glossRefl = sampleEnvironment(reflect(-viewDir, normal), GLOSS_ROUGHNESS);
  finalColor += glossRefl * (glossFresnel * GLOSS_INTENSITY);
`}}},li={name:`portal`,textures:[`portal`],bindings:{material:{baseColor:`vec4<f32>`,displayBaseColor:`vec4<f32>`}},gpu:{header:`
fn portalScreenUV(worldPos: vec3<f32>) -> vec2<f32> {
  let clip = camera.uViewProjectionMatrix * vec4<f32>(worldPos, 1.0);
  let ndc = clip.xy / clip.w;
  return vec2<f32>(ndc.x * 0.5 + 0.5, 1.0 - (ndc.y * 0.5 + 0.5));
}
`,fragment:{material:`
  let portalFeed = samplePortal(portalScreenUV(input.vPosition));
  let portalTint = inputTint(material.baseColor, material.displayBaseColor);

  albedo *= decodeFrame(portalFeed.rgb) * portalTint.rgb;
  alpha *= portalTint.a;
`}},gl:{header:`
vec2 portalScreenUV(vec3 worldPos) {
  vec4 clip = uViewProjectionMatrix * vec4(worldPos, 1.0);
  vec2 ndc = clip.xy / clip.w;
  return vec2(ndc.x * 0.5 + 0.5, 1.0 - (ndc.y * 0.5 + 0.5));
}
`,fragment:{material:`
  vec4 portalFeed = samplePortal(portalScreenUV(vPosition));
  vec4 portalTint = inputTint(material.baseColor, material.displayBaseColor);

  albedo *= decodeFrame(portalFeed.rgb) * portalTint.rgb;
  alpha *= portalTint.a;
`}}};var ui=class extends C{_skipsToneCurve=!0;colorSpace=`display`;lit=!1;constructor(e={}){super({...e,descriptor:{bitsGpu:[li],bitsGl:[li]},textures:{portal:e.texture,...e.textures}})}_toOptions(){return{...super._toOptions(),texture:this.textures.portal}}};const di={name:`toonMaterial`,requires:[ve,_e],bindings:{material:{baseColor:`vec4<f32>`,bands:`f32`,specularSize:`f32`,rimPower:`f32`,rimIntensity:`f32`,alphaCutoff:`f32`}},gpu:{fragment:{material:`
  var baseColor = material.baseColor;

  baseColor *= vec4<f32>(baseTex.rgb / max(baseTex.a, 0.001), baseTex.a);

  albedo *= baseColor.rgb;

  var viewDir = normalize(camera.uCameraPosition.xyz - input.vPosition);
  let bands = max(material.bands, 1.0);
  let specularSize = material.specularSize;
  let rimPower = material.rimPower;
  let rimIntensity = material.rimIntensity;
`}},gl:{fragment:{material:`
  vec4 baseColor = material.baseColor;

  baseColor *= vec4(baseTex.rgb / max(baseTex.a, 0.001), baseTex.a);

  albedo *= baseColor.rgb;

  vec3 viewDir = normalize(uCameraPosition.xyz - vPosition);
  float bands = max(material.bands, 1.0);
  float specularSize = material.specularSize;
  float rimPower = material.rimPower;
  float rimIntensity = material.rimIntensity;
`}}},fi=Ce({name:`toonLighting`,preLighting:{gpu:`
  var diffuseLight = vec3<f32>(0.0);
  var specLight = vec3<f32>(0.0);

  let ambientColor = global.uGlobalLightParams.xyz;
  diffuseLight += ambientColor * 0.4;
`,gl:`
  vec3 diffuseLight = vec3(0.0);
  vec3 specLight = vec3(0.0);

  diffuseLight += uGlobalLightParams.xyz * 0.4;
`},perLight:{gpu:`
    let litAmount = nDotL * attenuation * shadow;

    let quantized = floor(litAmount * bands + 0.5) / bands;
    diffuseLight += light.color * quantized;

    let halfVector = normalize(viewDir + lightDir);
    let nDotH = max(dot(normal, halfVector), 0.0);
    let specStep = smoothstep(1.0 - specularSize - 0.02, 1.0 - specularSize, nDotH);
    specLight += light.color * specStep * shadow * step(0.01, litAmount);
`,gl:`
    float litAmount = nDotL * attenuation * shadow;

    float quantized = floor(litAmount * bands + 0.5) / bands;
    diffuseLight += light.color * quantized;

    vec3 halfVector = normalize(viewDir + lightDir);
    float nDotH = max(dot(normal, halfVector), 0.0);
    float specStep = smoothstep(1.0 - specularSize - 0.02, 1.0 - specularSize, nDotH);
    specLight += light.color * specStep * shadow * step(0.01, litAmount);
`},postLighting:{gpu:`
  let nDotV = max(dot(normal, viewDir), 0.0);
  let rimFactor = pow(1.0 - nDotV, rimPower) * rimIntensity;

  finalColor = albedo * diffuseLight + specLight * 0.5 + vec3<f32>(rimFactor);
`,gl:`
  float nDotV = max(dot(normal, viewDir), 0.0);
  float rimFactor = pow(1.0 - nDotV, rimPower) * rimIntensity;

  finalColor = albedo * diffuseLight + specLight * 0.5 + vec3(rimFactor);
`}});var pi=class e extends C{static defaultOptions={bands:3,specularSize:.15,rimPower:3,rimIntensity:.4,outline:!0};constructor(t={}){let{bands:n,specularSize:r,rimPower:i,rimIntensity:a,outline:o,...s}={...e.defaultOptions,...b(t)},c=[Ge,ve,_e,di,fi],l=[Ge,ve,_e,di,fi];s.alphaMode===`mask`&&(c.push(ge),l.push(ge)),super({...s,descriptor:{bitsGpu:c,bitsGl:l},passes:{outline:o,...s.passes}}),this.data.bands=n,this.data.specularSize=r,this.data.rimPower=i,this.data.rimIntensity=a}_toOptions(){let e=super._toOptions(),{outline:t,...n}=e.passes??{},{bands:r,specularSize:i,rimPower:a,rimIntensity:o}=this.data;return{...e,passes:n,outline:!!t,bands:r,specularSize:i,rimPower:a,rimIntensity:o}}},mi=class e{width=0;height=0;depth=0;static defaultOptions={width:1,height:1,depth:1};constructor(t={}){let{width:n,height:r,depth:i}={...e.defaultOptions,...b(t)};this.width=n,this.height=r,this.depth=i}sample(e,t,n){t.set((e()-.5)*this.width,(e()-.5)*this.height,(e()-.5)*this.depth),n.set(0,1,0)}},hi=class e{angle=0;radius=0;static defaultOptions={angle:25,radius:0};constructor(t={}){let{angle:n,radius:r}={...e.defaultOptions,...b(t)};this.angle=n,this.radius=r}sample(e,t,n){let r=e()*Math.PI*2,i=this.radius*Math.sqrt(e());t.set(Math.cos(r)*i,0,Math.sin(r)*i);let o=1-e()*(1-Math.cos(this.angle*a)),s=Math.sqrt(Math.max(0,1-o*o)),c=e()*Math.PI*2;n.set(Math.cos(c)*s,o,Math.sin(c)*s)}},gi=class{sample(e,t,n){t.set(0,0,0),n.set(0,1,0)}},_i=class e{radius=0;shell;static defaultOptions={radius:1,shell:!1};constructor(t={}){let{radius:n,shell:r}={...e.defaultOptions,...b(t)};this.radius=n,this.shell=r}sample(e,t,n){vi(e,n);let r=this.shell?this.radius:this.radius*Math.cbrt(e());t.set(n.x*r,n.y*r,n.z*r)}};function vi(e,t){let n=e()*2-1,r=Math.sqrt(Math.max(0,1-n*n)),i=e()*Math.PI*2;t.set(Math.cos(i)*r,n,Math.sin(i)*r)}function X(e,t,n,r){n===void 0?(e[t]=r,e[t+1]=r):typeof n==`number`?(e[t]=n,e[t+1]=n):(e[t]=n[0],e[t+1]=n[1])}function yi(e,t,n){let r=e[t],i=e[t+1];return r===i?r:r+(i-r)*n()}function bi(e){let t=[Me,Ne];e.spin!==void 0&&t.push(Fe),e.sizeEnd!==void 0&&t.push(Pe),e.alphaEnd!==void 0&&t.push(Oe),e.colorEnd!==void 0&&t.push(ke);let n=Array.isArray(e.texture)?e.texture:null;if(!n||n.length<=1||e.frameMode===`random`)return{bits:t,texture:e.texture,grid:null,ownsTexture:!1};t.push(e.frameMode===`animate`?je:Ae);let r=n[0].source;for(let t=1;t<n.length;t++)if(n[t].source!==r)throw Error(`[ParticleSystem3D] frameMode '${e.frameMode}' needs every frame on one sheet; frame ${t} is on another source.`);let i=Math.max(1,Math.round(r.width/n[0].width)),a=Math.max(1,Math.round(r.height/n[0].height));return{bits:t,texture:new g({source:r}),grid:[i,a,n.length],ownsTexture:!0}}const xi=0,Si=1,Ci=2,wi=3;function Ti(e){return e===void 0?0:typeof e==`function`?3:Array.isArray(e)?2:1}const Ei=0,Di=1,Oi=2,ki=3,Ai=4,ji=5,Mi=0,Ni=1,Pi=2,Fi=4,Ii=5,Li={x:0,y:0,z:0};function Ri(e){let t=/x(\d)$/.exec(e);return t?Number(t[1]):1}function zi(e){return e.startsWith(`float32`)?0:e===`unorm8x4`?2:e===`unorm16x4`?3:-1}function Bi(e,t,n,r){let{floatStride:i,world:a,randomFrames:o}=r,s=[],c=e=>{s.push(e)};c(`const rng = ctx.rng, spreads = ctx.spreads, shape = ctx.shape, pos = ctx.pos, dir = ctx.dir, origin3 = ctx.origin3;`),c(`const wt = ctx.worldTransform, pf = ctx.packedFrames, f32 = ctx.f32, u32 = ctx.u32, u16 = ctx.u16;`),c(`const capacity = ctx.capacity, frameCount = ctx.frameCount, packed = ctx.packed;`),c(`const packedColor = plan.packedColor;`);for(let n=0;n<e.length;n++){let r=t[n];(r===1||r===3)&&c(`const raw${n} = plan.raw[${n}];`),r===2&&c(`const lo${n} = plan.lo[${n}], hi${n} = plan.hi[${n}];`),e[n].store===5&&c(`const pk${n} = packed[${n}];`)}(n===1||n===3)&&c(`const posRaw = plan.positionRaw;`),n===2&&c(`const posLo = plan.positionLo, posHi = plan.positionHi;`),c(`let index = first;`),c(`for (let n = 0; n < count; n++) {`),c(`  const o0 = index * ${Vi*i}, o1 = o0 + ${i}, o2 = o1 + ${i}, o3 = o2 + ${i};`),c(`  shape.sample(rng, pos, dir);`),n===0?a&&c(`  pos.applyMatrix4(wt);`):n===1?c(`  pos.set(posRaw.x + pos.x, posRaw.y + pos.y, posRaw.z + pos.z);`):n===2?(c(`  origin3.set(posLo.x + (posHi.x - posLo.x) * rng(), posLo.y + (posHi.y - posLo.y) * rng(), posLo.z + (posHi.z - posLo.z) * rng());`),c(`  pos.set(origin3.x + pos.x, origin3.y + pos.y, origin3.z + pos.z);`)):c(`  { const q = posRaw(rng, n); pos.set(q.x + pos.x, q.y + pos.y, q.z + pos.z); }`),a&&c(`  dir.transformDirection(wt);`),c(Z(`f32`,0,`pos.x`)+Z(`f32`,1,`pos.y`)+Z(`f32`,2,`pos.z`));for(let n=0;n<e.length;n++){let r=e[n],i=t[n],a=r.index+r.offset;if(r.store===4){c(`  { const h0 = (o0 + ${a}) * 2, h1 = (o1 + ${a}) * 2, h2 = (o2 + ${a}) * 2, h3 = (o3 + ${a}) * 2;`),c(o?`    const w = (Math.floor(rng() * frameCount) % frameCount) * 4;`:`    const w = 0;`);for(let e=0;e<4;e++)c(`    u16[h0 + ${e}] = pf[w + ${e}]; u16[h1 + ${e}] = pf[w + ${e}]; u16[h2 + ${e}] = pf[w + ${e}]; u16[h3 + ${e}] = pf[w + ${e}];`);c(`  }`);continue}if(r.store===5){c(Z(`u32`,a,`pk${n}`));continue}if(r.components===1){let e=Ui(n,i,r);r.store===1?(c(`  { const v = ${e}; const a8 = v <= 0 ? 0 : v >= 1 ? 255 : (v * 255 + 0.5) | 0;`),c(`    const c = ((packedColor & 0xffffff) | (a8 << 24)) >>> 0;${Z(`u32`,a,`c`)} }`)):c(`  { const v = ${e};${Z(`f32`,a,`v`)} }`);continue}let s=r.components,l=[`x`,`y`,`z`,`w`].slice(0,s);if(c(`  {`),i===0?r.source===3?(c(`    const mn = spreads[${Hi}], mx = spreads[${Hi+1}];`),c(`    const speed = mn === mx ? mn : mn + (mx - mn) * rng();`),c(`    const x = dir.x * speed, y = dir.y * speed, z = dir.z * speed;`)):c(`    const ${l.map(e=>`${e} = 0`).join(`, `)};`):c(i===1?`    const ${l.map(e=>`${e} = raw${n}.${e}`).join(`, `)};`:i===2?`    const ${l.map(e=>`${e} = lo${n}.${e} + (hi${n}.${e} - lo${n}.${e}) * rng()`).join(`, `)};`:`    const q = raw${n}(rng, n); const ${l.map(e=>`${e} = q.${e}`).join(`, `)};`),r.store===0)for(let e=0;e<s;e++)c(`  `+Z(`f32`,a+e,l[e]));else if(r.store===2){for(let e of l)c(`    const ${e}8 = ${e} <= 0 ? 0 : ${e} >= 1 ? 255 : (${e} * 255 + 0.5) | 0;`);c(`    const c = (x8 | (y8 << 8) | (z8 << 16) | (w8 << 24)) >>> 0;`),c(`  `+Z(`u32`,a,`c`))}else{c(`    const h0 = (o0 + ${a}) * 2, h1 = (o1 + ${a}) * 2, h2 = (o2 + ${a}) * 2, h3 = (o3 + ${a}) * 2;`);for(let e=0;e<4;e++){let t=l[e];c(`    { const s = ${t} <= 0 ? 0 : ${t} >= 1 ? 65535 : (${t} * 65535 + 0.5) | 0; u16[h0 + ${e}] = s; u16[h1 + ${e}] = s; u16[h2 + ${e}] = s; u16[h3 + ${e}] = s; }`)}}c(`  }`)}return c(`  index = index + 1 === capacity ? 0 : index + 1;`),c(`}`),c(`return index;`),Function(`ctx`,`plan`,`clock`,`first`,`count`,s.join(`
`))}const Vi=4,Hi=2;function Z(e,t,n){return` ${e}[o0 + ${t}] = ${n}; ${e}[o1 + ${t}] = ${n}; ${e}[o2 + ${t}] = ${n}; ${e}[o3 + ${t}] = ${n};`}function Ui(e,t,n){return t===1?`raw${e}`:t===2?`lo${e} + (hi${e} - lo${e}) * rng()`:t===0?n.source===1?`(spreads[${n.spread}] === spreads[${n.spread+1}] ? spreads[${n.spread}] : spreads[${n.spread}] + (spreads[${n.spread+1}] - spreads[${n.spread}]) * rng())`:n.source===2?`clock`:`0`:`raw${e}(rng, n)`}function Q(e,t,n){return e+(t-e)*n}function Wi(e,t,n,r){let{floatStride:i,world:a,randomFrames:o}=r,s=e.length,c=new Int32Array(s*5),l=Int32Array.from(t),u=e.map(()=>({x:0,y:0,z:0,w:0})),d=new Uint32Array(i),f=new Float32Array(d.buffer),p=new Uint16Array(d.buffer);for(let t=0;t<s;t++){let n=e[t];c.set([n.index+n.offset,n.components,n.source,n.store,n.spread],t*5)}return(e,t,r,m,h)=>{let{rng:g,spreads:_,shape:v,pos:y,dir:b,origin3:x,worldTransform:S,packedFrames:C,frameCount:w,packed:ee,capacity:te}=e,T=e.u32,E=t.raw,D=t.lo,O=t.hi,k=t.packedColor,A=m;for(let e=0;e<h;e++){if(v.sample(g,y,b),n!==0){let r;if(n===1)r=t.positionRaw;else if(n===2){let e=t.positionLo,n=t.positionHi;r=x.set(Q(e.x,n.x,g()),Q(e.y,n.y,g()),Q(e.z,n.z,g()))}else r=t.positionRaw(g,e);y.set(r.x+y.x,r.y+y.y,r.z+y.z)}else a&&y.applyMatrix4(S);a&&b.transformDirection(S),f[0]=y.x,f[1]=y.y,f[2]=y.z;for(let t=0,n=0;t<s;t++,n+=5){let i=l[t],a=c[n],s=c[n+1],m=c[n+2],h=c[n+3];if(h===4){let e=(o?Math.floor(g()*w):0)%w*4,t=a*2;p[t]=C[e],p[t+1]=C[e+1],p[t+2]=C[e+2],p[t+3]=C[e+3];continue}if(h===5){d[a]=ee[t];continue}if(s===1){let o;if(o=i===0?m===1?yi(_,c[n+4],g):m===2?r:0:i===1?E[t]:i===2?Q(D[t],O[t],g()):E[t](g,e),h===1){let e=o<=0?0:o>=1?255:o*255+.5|0;d[a]=(k&0xffffff|e<<24)>>>0}else f[a]=o;continue}let v=u[t];if(i===0){if(m===3){let e=yi(_,2,g);v.x=b.x*e,v.y=b.y*e,v.z=b.z*e}else v.x=v.y=v.z=v.w=0}else if(i===1){let e=E[t];v.x=e.x,v.y=e.y,v.z=e.z,v.w=e.w}else if(i===2){let e=D[t],n=O[t];v.x=Q(e.x,n.x,g()),v.y=Q(e.y,n.y,g()),s>2&&(v.z=Q(e.z,n.z,g())),s>3&&(v.w=Q(e.w,n.w,g()))}else{let n=E[t](g,e);v.x=n.x,v.y=n.y,v.z=n.z,v.w=n.w}if(h===0)f[a]=v.x,f[a+1]=v.y,s>2&&(f[a+2]=v.z),s>3&&(f[a+3]=v.w);else if(h===2)d[a]=(He(v.x)|He(v.y)<<8|He(v.z)<<16|He(v.w)<<24)>>>0;else{let e=a*2;p[e]=Ve(v.x),p[e+1]=Ve(v.y),p[e+2]=Ve(v.z),p[e+3]=Ve(v.w)}}for(let e=0,t=A*4*i;e<4;e++,t+=i)for(let e=0;e<i;e++)T[t+e]=d[e];A=A+1===te?0:A+1}return A}}const Gi=S(),Ki=/* @__PURE__ */ new Map;function qi(e,t){let n=`${t.floatStride}${t.world?`w`:`l`}${t.randomFrames?`r`:`f`}`;for(let t of e)n+=`|${t.index+t.offset}.${t.components}.${t.source}.${t.store}.${t.spread}`;return n}function Ji(e,t,n,r,i){let a=`${e}|${n.join(``)}${r}`,o=Ki.get(a);return o===void 0&&(o=(Gi?Bi:Wi)(t,n,r,i),Ki.set(a,o)),o}const $={life:0,speed:2,size:4,sizeEnd:6,alpha:8,alphaEnd:10,startRotation:12,spin:14},Yi=new F,Xi=new F,Zi=new F,Qi=new j;var $i=class e extends oe{shape;onUpdate=null;_bursts;_burstNext;_createRandom;_gravity=null;_drag=null;_frameMode;_frameRate=0;_hasShaderFlipbook;_gridSheet;_colorStart=0;_spawnAttributes;_plan;_spawnContext;_spawnShape;_spawnSignature;_spawns=/* @__PURE__ */ new Map;_spawnTransform=new j;_cursor=0;_emitRate=0;_playing;_accumulator=0;_time=0;_clock=0;_autoUpdate=!1;static defaultOptions={...oe.defaultOptions,shape:new gi,emitRate:10,autoPlay:!0,autoUpdate:!0,life:1,speed:0,size:1,alpha:1,startRotation:0,color:0xffffff,frameMode:`random`,frameRate:12,createRandom:()=>Re(Math.random().toString(36))};constructor(t={}){let n={...e.defaultOptions,...b(t)},r=bi(n),{emitRate:i,bursts:a,shape:o,life:s,speed:c,size:l,startRotation:u,spin:d,alpha:f,color:p,sizeEnd:m,alphaEnd:h,colorEnd:g,gravity:_,drag:v,frameMode:y,frameRate:x,createRandom:S,autoUpdate:C,autoPlay:w,onUpdate:ee,extraBits:te,parent:T,...E}=n;super({label:`ParticleSystem3D`,...E,texture:r.texture,extraBits:[...r.bits,...te??[]]}),this.shape=o,this._bursts=[...a??[]],this._gridSheet=r.ownsTexture?r.texture:null,this._burstNext=new Float64Array(this._bursts.length),this._createRandom=S,this.onUpdate=ee??null,this._emitRate=i,this._playing=w,this._frameMode=y,this._frameRate=x,this._hasShaderFlipbook=r.grid!==null,this._colorStart=ea(p);let D=/* @__PURE__ */ new Float32Array(16);X(D,$.life,s,1),X(D,$.speed,c,0),X(D,$.size,l,1),X(D,$.sizeEnd,m,1),X(D,$.alpha,f,1),X(D,$.alphaEnd,h,1),X(D,$.startRotation,u,0),X(D,$.spin,d,0);let O=ta(this.data.offsets,{sizeEnd:m,alphaEnd:h,spin:d,colorEnd:g,extraBits:te});this._spawnAttributes=O,this._plan={kind:O.map(()=>0),raw:O.map(()=>void 0),lo:O.map(()=>void 0),hi:O.map(()=>void 0),position:0,positionRaw:void 0,positionLo:Li,positionHi:Li,packedColor:this._colorStart};let k=this.textures.length;this._spawnShape={floatStride:this.data.floatStride,world:this.space===`world`,randomFrames:k>1&&this._frameMode===`random`},this._spawnSignature=qi(O,this._spawnShape),this._spawnContext={rng:Math.random,spreads:D,shape:this.shape,pos:Yi,dir:Xi,origin3:Zi,worldTransform:this._spawnTransform,packedFrames:this._packedFrames,frameCount:k,packed:Uint32Array.from(O,e=>e.packed),capacity:this.capacity,f32:this.data.f32,u32:this.data.u32,u16:this.data.u16},this._seek(0),this.gravity=_??null,this.drag=v??null,r.grid&&(this.uniforms.uFlipbookGrid=r.grid,this._frameMode===`animate`&&(this.uniforms.uFrameRate=this._frameRate)),this.autoUpdate=C,T?.addChild(this)}get time(){return this._clock}set time(e){this._clock=e,this.uniforms.uParticleTime=e}get emitRate(){return this._emitRate}set emitRate(e){this._emitRate=e}get playing(){return this._playing}get gravity(){return this._gravity}set gravity(e){this._gravity=e===null?null:typeof e==`number`?(this._gravity??new F).set(0,-e,0):(this._gravity??new F).set(e.x,e.y,e.z);let t=this._gravity;this.uniforms.uGravity=t?[t.x,t.y,t.z]:[0,0,0]}get drag(){return this._drag}set drag(e){this._drag=e,this.uniforms.uDrag=e??0}get frameRate(){return this._frameRate}set frameRate(e){this._frameRate=e,this._hasShaderFlipbook&&this._frameMode===`animate`&&(this.uniforms.uFrameRate=e)}get autoUpdate(){return this._autoUpdate}set autoUpdate(e){e!==this._autoUpdate&&(this._autoUpdate=e,e?_.shared.add(this._onTick,void 0,v.LOW+1):_.shared.remove(this._onTick))}play(){this._playing=!0}stop(){this._playing=!1}gotoAndPlay(e){this._seek(e),this.play()}gotoAndStop(e){this._seek(e),this.stop()}spawn(e,t){let n=this._plan,r=t;r!==void 0&&this._checkOverrides(r);let i=this._spawnAttributes,a=this._spawnContext.packed,o=-1;for(let e=0;e<i.length;e++){let t=i[e].key,s=t===``?void 0:r?.[t];s!==void 0&&i[e].source===4&&(a[e]=ea(s),o=e,s=void 0);let c=Ti(s);n.raw[e]=s,n.kind[e]=c,n.lo[e]=c===2?s[0]:void 0,n.hi[e]=c===2?s[1]:void 0}if(n.positionRaw=r?.position,n.position=Ti(n.positionRaw),n.position===2){let e=n.positionRaw;n.positionLo=e[0],n.positionHi=e[1]}n.packedColor=r?.color===void 0?this._colorStart:ea(r.color),this._spawnBatch(Math.min(e,this.capacity)),o>=0&&(a[o]=i[o].packed)}setParticle(e,t){super.setParticle(e,t)}update(e){let t=e?Math.min(e.deltaMS/1e3,.1):1/60;if(t>0){if(this._clock+=t,this.uniforms.uParticleTime=this._clock,this._playing){this._time+=t,this._emitBursts(),this._accumulator+=this._emitRate*t;let e=this._accumulator|0;e>0&&(this._accumulator-=e,e>this.capacity&&(e=this.capacity),this._resetPlan(),this._spawnBatch(e))}this.onUpdate?.(t,this),this.upload()}}clear(){this._cursor=0,this._accumulator=0,super.clear()}_onTick=e=>{this.update(e)};destroy(e){this.destroyed||(this.autoUpdate=!1,this.onUpdate=null,this._createRandom=null,super.destroy(e),this._gridSheet?.destroy(!1))}_seek(e){if(!Number.isFinite(e))throw RangeError(`[ParticleSystem3D] time must be a finite number of seconds, got ${e}`);this._time=e,this._accumulator=0,this._spawnContext.rng=this._createRandom();for(let t=0;t<this._bursts.length;t++){let{time:n,repeatEvery:r}=this._bursts[t],i=n;e>n&&(i=r!==void 0&&r>0?n+Math.ceil((e-n)/r)*r:1/0),this._burstNext[t]=i}}_emitBursts(){let e=this._bursts;for(let t=0;t<e.length;t++){let n=e[t],r=this._burstNext[t],i=n.repeatEvery!==void 0&&n.repeatEvery>0?n.repeatEvery:0,a=Math.ceil(this.capacity/Math.max(1,n.count)),o=0;for(;this._time>=r;){if(this.spawn(n.count),i===0){r=1/0;break}r+=i,++o>=a&&this._time>=r&&(r+=(Math.floor((this._time-r)/i)+1)*i)}this._burstNext[t]=r}}_resetPlan(){let e=this._plan;e.kind.fill(0),e.raw.fill(void 0),e.lo.fill(void 0),e.hi.fill(void 0),e.position=0,e.positionRaw=void 0,e.packedColor=this._colorStart}_spawnBatch(e){let t=this._plan,n=t.kind.join(``)+t.position,r=this._spawns.get(n);r===void 0&&(r=Ji(this._spawnSignature,this._spawnAttributes,t.kind,t.position,this._spawnShape),this._spawns.set(n,r));let i=this._spawnContext;i.shape=this.shape,this._spawnShape.world&&this._refreshSpawnTransform();let a=this._cursor,o=this.capacity,s=a+e-1;this._cursor=r(i,t,this._clock,a,e),s<o?this.markDirty(a,s):(this.markDirty(a,o-1),this.markDirty(0,s-o))}_checkOverrides(e){let t=this._spawnAttributes;for(let n in e){let r=e[n];if(n===`color`||r===void 0)continue;let i=n===`position`?3:0;if(i===0){for(let e=0;e<t.length;e++)if(t[e].key===n){i=t[e].components;break}if(i===0)throw Error(`[ParticleSystem3D] spawn(): nothing takes '${n}'.`);if(n===`colorEnd`)continue}let a=Ti(r);if(a===1)we(n,r,i);else if(a===2){let e=r;we(n,e[0],i),we(n,e[1],i)}}}_refreshSpawnTransform(){We(this,Qi.identity()),this._localTransformDirty&&=(this.updateLocalTransform(),!1),Qi.multiply(this.localTransform,this._spawnTransform)}};function ea(e){return De(typeof e==`number`?e:i.shared.setValue(e).toNumber(),1)}function ta(e,t){let{sizeEnd:n,alphaEnd:r,spin:i,colorEnd:a,extraBits:o}=t,s=t=>e[t]/4,c=/* @__PURE__ */ new Set([`aPosition`,`aUV`]),l=(e,t,n,r,i,a,o,l=0)=>(c.add(t),{key:e,index:s(t),offset:n,components:r,source:i,spread:a,packed:l,store:o}),u=[l(`velocity`,`aVel`,0,3,3,0,0),l(`life`,`aLife`,0,1,1,$.life,0),l(`size`,`aParticleSizeRot`,0,1,1,$.size,0),l(`alpha`,`aParticleColor`,0,1,1,$.alpha,1),l(`startRotation`,`aParticleSizeRot`,1,1,1,$.startRotation,0)];e.aParticleUVFrame!==void 0&&u.push(l(``,`aParticleUVFrame`,0,4,5,0,4)),u.push(l(``,`aBirth`,0,1,2,0,0)),n!==void 0&&u.push(l(`sizeEnd`,`aSizeEnd`,0,1,1,$.sizeEnd,0)),r!==void 0&&u.push(l(`alphaEnd`,`aAlphaEnd`,0,1,1,$.alphaEnd,0)),i!==void 0&&u.push(l(`spin`,`aSpin`,0,1,1,$.spin,0)),a!==void 0&&u.push(l(`colorEnd`,`aColorEnd`,0,4,4,0,5,ea(a)));for(let[t,n]of Object.entries(xe([...o??[]]))){if(c.has(t)||e[t]===void 0)continue;let r=zi(n);if(r<0)throw Error(`[ParticleSystem3D] cannot spawn into '${t}': no packer for the format '${n}'.`);u.push(l(t,t,0,Ri(n),0,0,r))}return u}const na={gpu:`
fn effect(uv: vec2<f32>) -> vec4<f32> {
  let t = inputTexel();
  let c = 0.25 * (sampleColor(uv + vec2<f32>(-t.x, -t.y)) + sampleColor(uv + vec2<f32>(t.x, -t.y))
    + sampleColor(uv + vec2<f32>(-t.x, t.y)) + sampleColor(uv + vec2<f32>(t.x, t.y)));
  let threshold = fx.uBloom.x;
  let knee = fx.uBloom.y;
  let brightness = max(c.r, max(c.g, c.b));
  var soft = clamp(brightness - threshold + knee, 0.0, 2.0 * knee);
  soft = soft * soft / (4.0 * knee + 0.00001);
  let contribution = max(soft, brightness - threshold) / max(brightness, 0.00001);
  return vec4<f32>(c.rgb * contribution, 1.0);
}
`,gl:`
vec4 effect(vec2 uv) {
  vec2 t = inputTexel();
  vec4 c = 0.25 * (sampleColor(uv + vec2(-t.x, -t.y)) + sampleColor(uv + vec2(t.x, -t.y))
    + sampleColor(uv + vec2(-t.x, t.y)) + sampleColor(uv + vec2(t.x, t.y)));
  float threshold = uBloom.x;
  float knee = uBloom.y;
  float brightness = max(c.r, max(c.g, c.b));
  float soft = clamp(brightness - threshold + knee, 0.0, 2.0 * knee);
  soft = soft * soft / (4.0 * knee + 0.00001);
  float contribution = max(soft, brightness - threshold) / max(brightness, 0.00001);
  return vec4(c.rgb * contribution, 1.0);
}
`},ra={gpu:`
fn effect(uv: vec2<f32>) -> vec4<f32> {
  let t = inputTexel();
  let a = sampleColor(uv + vec2<f32>(-2.0, 2.0) * t).rgb;
  let b = sampleColor(uv + vec2<f32>(0.0, 2.0) * t).rgb;
  let c = sampleColor(uv + vec2<f32>(2.0, 2.0) * t).rgb;
  let d = sampleColor(uv + vec2<f32>(-2.0, 0.0) * t).rgb;
  let e = sampleColor(uv).rgb;
  let f = sampleColor(uv + vec2<f32>(2.0, 0.0) * t).rgb;
  let g = sampleColor(uv + vec2<f32>(-2.0, -2.0) * t).rgb;
  let h = sampleColor(uv + vec2<f32>(0.0, -2.0) * t).rgb;
  let i = sampleColor(uv + vec2<f32>(2.0, -2.0) * t).rgb;
  let j = sampleColor(uv + vec2<f32>(-1.0, 1.0) * t).rgb;
  let k = sampleColor(uv + vec2<f32>(1.0, 1.0) * t).rgb;
  let l = sampleColor(uv + vec2<f32>(-1.0, -1.0) * t).rgb;
  let m = sampleColor(uv + vec2<f32>(1.0, -1.0) * t).rgb;
  let color = e * 0.125 + (a + c + g + i) * 0.03125 + (b + d + f + h) * 0.0625 + (j + k + l + m) * 0.125;
  return vec4<f32>(color, 1.0);
}
`,gl:`
vec4 effect(vec2 uv) {
  vec2 t = inputTexel();
  vec3 a = sampleColor(uv + vec2(-2.0, 2.0) * t).rgb;
  vec3 b = sampleColor(uv + vec2(0.0, 2.0) * t).rgb;
  vec3 c = sampleColor(uv + vec2(2.0, 2.0) * t).rgb;
  vec3 d = sampleColor(uv + vec2(-2.0, 0.0) * t).rgb;
  vec3 e = sampleColor(uv).rgb;
  vec3 f = sampleColor(uv + vec2(2.0, 0.0) * t).rgb;
  vec3 g = sampleColor(uv + vec2(-2.0, -2.0) * t).rgb;
  vec3 h = sampleColor(uv + vec2(0.0, -2.0) * t).rgb;
  vec3 i = sampleColor(uv + vec2(2.0, -2.0) * t).rgb;
  vec3 j = sampleColor(uv + vec2(-1.0, 1.0) * t).rgb;
  vec3 k = sampleColor(uv + vec2(1.0, 1.0) * t).rgb;
  vec3 l = sampleColor(uv + vec2(-1.0, -1.0) * t).rgb;
  vec3 m = sampleColor(uv + vec2(1.0, -1.0) * t).rgb;
  vec3 color = e * 0.125 + (a + c + g + i) * 0.03125 + (b + d + f + h) * 0.0625 + (j + k + l + m) * 0.125;
  return vec4(color, 1.0);
}
`},ia={gpu:`
fn effect(uv: vec2<f32>) -> vec4<f32> {
  let o = 0.5 * inputTexel();
  let tent = 0.25 * (sampleColor(uv + vec2<f32>(-o.x, -o.y)) + sampleColor(uv + vec2<f32>(o.x, -o.y))
    + sampleColor(uv + vec2<f32>(-o.x, o.y)) + sampleColor(uv + vec2<f32>(o.x, o.y)));
  let radius = fx.uBloomUp.x;
  return vec4<f32>(tent.rgb * radius, radius);
}
`,gl:`
vec4 effect(vec2 uv) {
  vec2 o = 0.5 * inputTexel();
  vec4 tent = 0.25 * (sampleColor(uv + vec2(-o.x, -o.y)) + sampleColor(uv + vec2(o.x, -o.y))
    + sampleColor(uv + vec2(-o.x, o.y)) + sampleColor(uv + vec2(o.x, o.y)));
  float radius = uBloomUp.x;
  return vec4(tent.rgb * radius, radius);
}
`},aa={gpu:`
fn effect(uv: vec2<f32>) -> vec4<f32> {
  let base = sampleColor(uv);
  return vec4<f32>(base.rgb + sampleColor2(uv).rgb * fx.uBloomCombine.x, base.a);
}
`,gl:`
vec4 effect(vec2 uv) {
  vec4 base = sampleColor(uv);
  return vec4(base.rgb + sampleColor2(uv).rgb * uBloomCombine.x, base.a);
}
`};var oa=class e extends ue{static defaultOptions={threshold:1,intensity:1,radius:.6,levels:5,resolution:.5};levels=0;resolution=0;_brightUniforms=new y({uBloom:{value:/* @__PURE__ */ new Float32Array(4),type:`vec4<f32>`}});_upUniforms=new y({uBloomUp:{value:/* @__PURE__ */ new Float32Array(4),type:`vec4<f32>`}});_combineUniforms=new y({uBloomCombine:{value:/* @__PURE__ */ new Float32Array(4),type:`vec4<f32>`}});constructor(t={}){let{threshold:n,intensity:r,radius:i,levels:a,resolution:o,...s}={...e.defaultOptions,...b(t)};super(s),this.levels=Math.max(1,Math.round(a)),this.resolution=o,this.threshold=n,this.intensity=r,this.radius=i}build(e,t){let n=e.sceneIsLinear?Te(t.renderer):void 0,r=[];for(let t=0;t<this.levels;t++)r.push(e.createColor({resolution:this.resolution/2**t,format:n,label:`bloomLevel${t}`}));e.addPass(new A({renderer:t.renderer,label:`bloom:bright`,fragment:na,uniforms:this._brightUniforms,reads:{color:t.input},writes:r[0]}));for(let n=1;n<this.levels;n++)e.addPass(new A({renderer:t.renderer,label:`bloom:down${n}`,fragment:ra,reads:{color:r[n-1]},writes:r[n]}));for(let n=this.levels-2;n>=0;n--)e.addPass(new A({renderer:t.renderer,label:`bloom:up${n}`,fragment:ia,uniforms:this._upUniforms,reads:{color:r[n+1]},writes:r[n],blendMode:`normal`}));e.addPass(new A({renderer:t.renderer,label:`bloom:combine`,fragment:aa,uniforms:this._combineUniforms,reads:{color:t.input,color2:r[0]},writes:t.output}))}get threshold(){return this._brightUniforms.uniforms.uBloom[0]}set threshold(e){this.writeLane(this._brightUniforms,`uBloom`,0,e),this.writeLane(this._brightUniforms,`uBloom`,1,e*.5)}get intensity(){return this._combineUniforms.uniforms.uBloomCombine[0]}set intensity(e){this.writeLane(this._combineUniforms,`uBloomCombine`,0,e)}get radius(){return this._upUniforms.uniforms.uBloomUp[0]}set radius(e){this.writeLane(this._upUniforms,`uBloomUp`,0,e)}};const sa={gpu:`
fn dofAmount(lz: f32) -> f32 {
  let range = fx.uDof.y;
  let t = clamp((abs(lz - fx.uDof.x) - range) / max(fx.uDof.z, 0.0001), 0.0, 1.0);
  return t * t * (3.0 - 2.0 * t);
}

fn dofCentreUv(cell: vec2<i32>, cells: vec2<i32>, sceneTexel: vec2<f32>) -> vec2<f32> {
  let sceneSize = vec2<i32>(round(1.0 / sceneTexel));
  return (vec2<f32>(((2 * cell + 1) * sceneSize) / (2 * cells)) + 0.5) * sceneTexel;
}

fn dofDebug(uv: vec2<f32>, base: vec3<f32>) -> vec4<f32> {
  let lz = linearDepth(sampleDepth(uv));
  let s = lz - fx.uDof.x;
  let grey = dot(base, vec3<f32>(0.299, 0.587, 0.114));
  let blurred = select(vec3<f32>(0.3, 0.55, 1.0), vec3<f32>(1.0, 0.45, 0.2), s < 0.0);
  let zone = mix(vec3<f32>(0.25, 1.0, 0.45), blurred, dofAmount(lz));
  let line = 1.0 - smoothstep(0.0, (fx.uDof.y + fx.uDof.z) * 0.02 + 0.02, abs(s));
  return vec4<f32>(mix(mix(vec3<f32>(grey * 0.4), zone, 0.55), vec3<f32>(1.0), line * 0.9), 1.0);
}
`,gl:`
float dofAmount(float lz) {
  float range = uDof.y;
  float t = clamp((abs(lz - uDof.x) - range) / max(uDof.z, 0.0001), 0.0, 1.0);
  return t * t * (3.0 - 2.0 * t);
}

vec2 dofCentreUv(ivec2 cell, ivec2 cells, vec2 sceneTexel) {
  ivec2 sceneSize = ivec2(round(1.0 / sceneTexel));
  return (vec2(((2 * cell + 1) * sceneSize) / (2 * cells)) + 0.5) * sceneTexel;
}

vec4 dofDebug(vec2 uv, vec3 base) {
  float lz = linearDepth(sampleDepth(uv));
  float s = lz - uDof.x;
  float grey = dot(base, vec3(0.299, 0.587, 0.114));
  vec3 blurred = s < 0.0 ? vec3(1.0, 0.45, 0.2) : vec3(0.3, 0.55, 1.0);
  vec3 zone = mix(vec3(0.25, 1.0, 0.45), blurred, dofAmount(lz));
  float line = 1.0 - smoothstep(0.0, (uDof.y + uDof.z) * 0.02 + 0.02, abs(s));
  return vec4(mix(mix(vec3(grey * 0.4), zone, 0.55), vec3(1.0), line * 0.9), 1.0);
}
`};function ca(e){return{gpu:`${sa.gpu}
const DOF_TAPS: i32 = ${e};
const DOF_GOLDEN: vec2<f32> = vec2<f32>(-0.7373688, 0.6754903);

fn effect(uv: vec2<f32>) -> vec4<f32> {
  let snap = inputTexel();
  let cell = floor(uv / texel());
  let cuv = dofCentreUv(vec2<i32>(cell), vec2<i32>(round(1.0 / texel())), snap);
  if (fx.uDofView.x > 0.5) { return dofDebug(cuv, sampleColor(cuv).rgb); }
  let px = viewTexel();
  let reach = fx.uDof.w;
  let cz = linearDepth(sampleDepth(cuv));
  let cr = dofAmount(cz) * reach;
  let cw = 1.0 / max(3.14159265 * cr * cr, 1.0);
  var sum = sampleColor(cuv) * cw;
  var wsum = cw;
  let turn = fract(52.9829189 * fract(dot(cell, vec2<f32>(0.06711056, 0.00583715)))) * 6.2831853;
  var dir = vec2<f32>(cos(turn), sin(turn));
  let area = 2.0 * reach / f32(DOF_TAPS);
  for (var i = 0; i < DOF_TAPS; i = i + 1) {
    let d = (f32(i) + 0.5) / f32(DOF_TAPS) * reach;
    let tuv = (floor((cuv + dir * d * px) / snap) + 0.5) * snap;
    let tz = linearDepth(sampleDepth(tuv));
    let tr = select(dofAmount(tz) * reach, cr, tz > cz);
    let w = clamp(tr - d + 0.5, 0.0, 1.0) * area * d / max(3.14159265 * tr * tr, 1.0);
    sum = sum + sampleColor(tuv) * w;
    wsum = wsum + w;
    dir = vec2<f32>(dir.x * DOF_GOLDEN.x - dir.y * DOF_GOLDEN.y, dir.x * DOF_GOLDEN.y + dir.y * DOF_GOLDEN.x);
  }
  return sum / wsum;
}
`,gl:`${sa.gl}
const int DOF_TAPS = ${e};
const vec2 DOF_GOLDEN = vec2(-0.7373688, 0.6754903);

vec4 effect(vec2 uv) {
  vec2 snap = inputTexel();
  vec2 cell = floor(uv / texel());
  vec2 cuv = dofCentreUv(ivec2(cell), ivec2(round(1.0 / texel())), snap);
  if (uDofView.x > 0.5) { return dofDebug(cuv, sampleColor(cuv).rgb); }
  vec2 px = viewTexel();
  float reach = uDof.w;
  float cz = linearDepth(sampleDepth(cuv));
  float cr = dofAmount(cz) * reach;
  float cw = 1.0 / max(3.14159265 * cr * cr, 1.0);
  vec4 sum = sampleColor(cuv) * cw;
  float wsum = cw;
  float turn = fract(52.9829189 * fract(dot(cell, vec2(0.06711056, 0.00583715)))) * 6.2831853;
  vec2 dir = vec2(cos(turn), sin(turn));
  float area = 2.0 * reach / float(DOF_TAPS);
  for (int i = 0; i < DOF_TAPS; i++) {
    float d = (float(i) + 0.5) / float(DOF_TAPS) * reach;
    vec2 tuv = (floor((cuv + dir * d * px) / snap) + 0.5) * snap;
    float tz = linearDepth(sampleDepth(tuv));
    float tr = tz > cz ? cr : dofAmount(tz) * reach;
    float w = clamp(tr - d + 0.5, 0.0, 1.0) * area * d / max(3.14159265 * tr * tr, 1.0);
    sum += sampleColor(tuv) * w;
    wsum += w;
    dir = vec2(dir.x * DOF_GOLDEN.x - dir.y * DOF_GOLDEN.y, dir.x * DOF_GOLDEN.y + dir.y * DOF_GOLDEN.x);
  }
  return sum / wsum;
}
`}}const la={gpu:`${sa.gpu}
fn effect(uv: vec2<f32>) -> vec4<f32> {
  let frame = sampleColor2(uv);
  if (fx.uDofView.x > 0.5) { return dofDebug(uv, frame.rgb); }
  let lowTexel = inputTexel();
  let sceneTexel = depthTexel();
  let z = linearDepth(sampleDepth(uv));
  let p = uv / lowTexel - 0.5;
  let corner = floor(p);
  let f = p - corner;
  let blurSize = vec2<i32>(round(1.0 / lowTexel));
  let c0 = clamp(vec2<i32>(corner), vec2<i32>(0), blurSize - 1);
  let c1 = clamp(vec2<i32>(corner) + 1, vec2<i32>(0), blurSize - 1);
  let b0 = (vec2<f32>(c0) + 0.5) * lowTexel;
  let b1 = (vec2<f32>(c1) + 0.5) * lowTexel;
  let s0 = dofCentreUv(c0, blurSize, sceneTexel);
  let s1 = dofCentreUv(c1, blurSize, sceneTexel);
  var blurSum = vec4<f32>(0.0);
  var frameSum = vec4<f32>(0.0);
  var wsum = 0.0;
  for (var k = 0; k < 4; k = k + 1) {
    let o = vec2<f32>(f32(k & 1), f32(k >> 1u));
    let hi = o > vec2<f32>(0.5);
    let c = select(b0, b1, hi);
    let s = select(s0, s1, hi);
    let near = clamp(1.0 - abs(linearDepth(sampleDepth(s)) - z) / z * 20.0, 0.001, 1.0);
    let w = mix(1.0 - f.x, f.x, o.x) * mix(1.0 - f.y, f.y, o.y) * near;
    blurSum = blurSum + sampleColor(c) * w;
    frameSum = frameSum + sampleColor2(s) * w;
    wsum = wsum + w;
  }
  let blurred = blurSum / wsum;
  let blurAmount = clamp(dofAmount(z) * fx.uDof.w - 0.5, 0.0, 1.0);
  return mix(max(frame + blurred - frameSum / wsum, vec4<f32>(0.0)), blurred, blurAmount);
}
`,gl:`${sa.gl}
vec4 effect(vec2 uv) {
  vec4 frame = sampleColor2(uv);
  if (uDofView.x > 0.5) { return dofDebug(uv, frame.rgb); }
  vec2 lowTexel = inputTexel();
  vec2 sceneTexel = depthTexel();
  float z = linearDepth(sampleDepth(uv));
  vec2 p = uv / lowTexel - 0.5;
  vec2 corner = floor(p);
  vec2 f = p - corner;
  ivec2 blurSize = ivec2(round(1.0 / lowTexel));
  ivec2 c0 = clamp(ivec2(corner), ivec2(0), blurSize - 1);
  ivec2 c1 = clamp(ivec2(corner) + 1, ivec2(0), blurSize - 1);
  vec2 b0 = (vec2(c0) + 0.5) * lowTexel;
  vec2 b1 = (vec2(c1) + 0.5) * lowTexel;
  vec2 s0 = dofCentreUv(c0, blurSize, sceneTexel);
  vec2 s1 = dofCentreUv(c1, blurSize, sceneTexel);
  vec4 blurSum = vec4(0.0);
  vec4 frameSum = vec4(0.0);
  float wsum = 0.0;
  for (int k = 0; k < 4; k++) {
    vec2 o = vec2(float(k & 1), float(k >> 1));
    bvec2 hi = greaterThan(o, vec2(0.5));
    vec2 c = mix(b0, b1, hi);
    vec2 s = mix(s0, s1, hi);
    float near = clamp(1.0 - abs(linearDepth(sampleDepth(s)) - z) / z * 20.0, 0.001, 1.0);
    float w = mix(1.0 - f.x, f.x, o.x) * mix(1.0 - f.y, f.y, o.y) * near;
    blurSum += sampleColor(c) * w;
    frameSum += sampleColor2(s) * w;
    wsum += w;
  }
  vec4 blurred = blurSum / wsum;
  float blurAmount = clamp(dofAmount(z) * uDof.w - 0.5, 0.0, 1.0);
  return mix(max(frame + blurred - frameSum / wsum, vec4(0.0)), blurred, blurAmount);
}
`},ua={high:ca(48),low:ca(16)};var da=class e extends ue{static defaultOptions={focusDistance:10,focusRange:1,focusFalloff:3,maxBlur:12,quality:`auto`,debug:!1};quality;uniforms=new y({uDof:{value:/* @__PURE__ */ new Float32Array(4),type:`vec4<f32>`},uDofView:{value:/* @__PURE__ */ new Float32Array(4),type:`vec4<f32>`}});fragment;constructor(t={}){let{focusDistance:n,focusRange:r,focusFalloff:i,maxBlur:a,quality:o,debug:s,...c}={...e.defaultOptions,...b(t)};super(c),this.quality=o===`auto`?x.any?`low`:`high`:o,this.fragment=ua[this.quality],this.focusDistance=n,this.focusRange=r,this.focusFalloff=i,this.maxBlur=a,this.debug=s}build(e,t){if(this.quality===`high`){super.build(e,t);return}let n=e.createColor({resolutionScale:.5,label:`depthOfFieldBlur`});e.addPass(new A({renderer:t.renderer,label:`depthOfField:blur`,fragment:this.fragment,uniforms:this.uniforms,reads:{color:t.input,depth:e.sceneDepth},writes:n})),e.addPass(new A({renderer:t.renderer,label:`depthOfField:merge`,fragment:la,uniforms:this.uniforms,reads:{color:n,color2:t.input,depth:e.sceneDepth},writes:t.output}))}get focusDistance(){return this.uniforms.uniforms.uDof[0]}set focusDistance(e){this.writeLane(this.uniforms,`uDof`,0,e)}get focusRange(){return this.uniforms.uniforms.uDof[1]}set focusRange(e){this.writeLane(this.uniforms,`uDof`,1,e)}get focusFalloff(){return this.uniforms.uniforms.uDof[2]}set focusFalloff(e){this.writeLane(this.uniforms,`uDof`,2,e)}get maxBlur(){return this.uniforms.uniforms.uDof[3]}set maxBlur(e){this.writeLane(this.uniforms,`uDof`,3,e)}get debug(){return this.uniforms.uniforms.uDofView[0]>.5}set debug(e){this.writeLane(this.uniforms,`uDofView`,0,+!!e)}};const fa={gpu:`
fn fxaaLuma(color: vec4<f32>) -> f32 {
  return dot(color.rgb, vec3<f32>(0.299, 0.587, 0.114));
}
fn effect(uv: vec2<f32>) -> vec4<f32> {
  let px = inputTexel();
  let halfTexel = px * 0.5;
  let colorNw = sampleColor(uv + vec2<f32>(-halfTexel.x, -halfTexel.y));
  let colorSw = sampleColor(uv + vec2<f32>(-halfTexel.x, halfTexel.y));
  let colorNe = sampleColor(uv + vec2<f32>(halfTexel.x, -halfTexel.y));
  let colorSe = sampleColor(uv + vec2<f32>(halfTexel.x, halfTexel.y));
  let center = sampleColor(uv);
  let lumaNw = fxaaLuma(colorNw);
  let lumaSw = fxaaLuma(colorSw);
  let lumaNe = fxaaLuma(colorNe) + 1.0 / 384.0;
  let lumaSe = fxaaLuma(colorSe);
  let lumaM = fxaaLuma(center);

  let lumaMax = max(max(lumaNe, lumaSe), max(lumaNw, lumaSw));
  let lumaMin = min(min(lumaNe, lumaSe), min(lumaNw, lumaSw));
  let lumaRange = max(lumaMax, lumaM) - min(lumaMin, lumaM);
  let alphaMax = max(max(colorNe.a, colorSe.a), max(colorNw.a, colorSw.a));
  let alphaMin = min(min(colorNe.a, colorSe.a), min(colorNw.a, colorSw.a));
  let alphaRange = max(alphaMax, center.a) - min(alphaMin, center.a);
  if (max(lumaRange, alphaRange) < max(fx.uFxaa.y, lumaMax * fx.uFxaa.x)) {
    return center;
  }

  let byAlpha = alphaRange > lumaRange;
  let dirSwMinusNe = select(lumaSw - lumaNe, colorSw.a - colorNe.a - 1.0 / 384.0, byAlpha);
  let dirSeMinusNw = select(lumaSe - lumaNw, colorSe.a - colorNw.a, byAlpha);
  let dir1 = normalize(vec2<f32>(dirSwMinusNe + dirSeMinusNw, dirSwMinusNe - dirSeMinusNw));
  let colorN1 = sampleColor(uv - dir1 * halfTexel);
  let colorP1 = sampleColor(uv + dir1 * halfTexel);

  let dirAbsMinTimesC = max(min(abs(dir1.x), abs(dir1.y)) * fx.uFxaa.z, 1e-6);
  let dir2 = clamp(dir1 / dirAbsMinTimesC, vec2<f32>(-2.0), vec2<f32>(2.0));
  let colorN2 = sampleColor(uv - dir2 * px * 2.0);
  let colorP2 = sampleColor(uv + dir2 * px * 2.0);

  let colorA = colorN1 + colorP1;
  let colorB = (colorN2 + colorP2) * 0.25 + colorA * 0.25;
  let edgeB = select(fxaaLuma(colorB), colorB.a, byAlpha);
  let edgeMin = select(lumaMin, alphaMin, byAlpha);
  let edgeMax = select(lumaMax, alphaMax, byAlpha);
  return select(colorB, colorA * 0.5, edgeB < edgeMin || edgeB > edgeMax);
}
`,gl:`
float fxaaLuma(vec4 color) {
  return dot(color.rgb, vec3(0.299, 0.587, 0.114));
}
vec4 effect(vec2 uv) {
  vec2 px = inputTexel();
  vec2 halfTexel = px * 0.5;
  vec4 colorNw = sampleColor(uv + vec2(-halfTexel.x, -halfTexel.y));
  vec4 colorSw = sampleColor(uv + vec2(-halfTexel.x, halfTexel.y));
  vec4 colorNe = sampleColor(uv + vec2(halfTexel.x, -halfTexel.y));
  vec4 colorSe = sampleColor(uv + vec2(halfTexel.x, halfTexel.y));
  vec4 center = sampleColor(uv);
  float lumaNw = fxaaLuma(colorNw);
  float lumaSw = fxaaLuma(colorSw);
  float lumaNe = fxaaLuma(colorNe) + 1.0 / 384.0;
  float lumaSe = fxaaLuma(colorSe);
  float lumaM = fxaaLuma(center);

  float lumaMax = max(max(lumaNe, lumaSe), max(lumaNw, lumaSw));
  float lumaMin = min(min(lumaNe, lumaSe), min(lumaNw, lumaSw));
  float lumaRange = max(lumaMax, lumaM) - min(lumaMin, lumaM);
  float alphaMax = max(max(colorNe.a, colorSe.a), max(colorNw.a, colorSw.a));
  float alphaMin = min(min(colorNe.a, colorSe.a), min(colorNw.a, colorSw.a));
  float alphaRange = max(alphaMax, center.a) - min(alphaMin, center.a);
  if (max(lumaRange, alphaRange) < max(uFxaa.y, lumaMax * uFxaa.x)) {
    return center;
  }

  bool byAlpha = alphaRange > lumaRange;
  float dirSwMinusNe = byAlpha ? colorSw.a - colorNe.a - 1.0 / 384.0 : lumaSw - lumaNe;
  float dirSeMinusNw = byAlpha ? colorSe.a - colorNw.a : lumaSe - lumaNw;
  vec2 dir1 = normalize(vec2(dirSwMinusNe + dirSeMinusNw, dirSwMinusNe - dirSeMinusNw));
  vec4 colorN1 = sampleColor(uv - dir1 * halfTexel);
  vec4 colorP1 = sampleColor(uv + dir1 * halfTexel);

  float dirAbsMinTimesC = max(min(abs(dir1.x), abs(dir1.y)) * uFxaa.z, 1e-6);
  vec2 dir2 = clamp(dir1 / dirAbsMinTimesC, -2.0, 2.0);
  vec4 colorN2 = sampleColor(uv - dir2 * px * 2.0);
  vec4 colorP2 = sampleColor(uv + dir2 * px * 2.0);

  vec4 colorA = colorN1 + colorP1;
  vec4 colorB = (colorN2 + colorP2) * 0.25 + colorA * 0.25;
  float edgeB = byAlpha ? colorB.a : fxaaLuma(colorB);
  float edgeMin = byAlpha ? alphaMin : lumaMin;
  float edgeMax = byAlpha ? alphaMax : lumaMax;
  return (edgeB < edgeMin || edgeB > edgeMax) ? colorA * 0.5 : colorB;
}
`};var pa=class e extends ue{static defaultOptions={stage:`afterToneMapping`,edgeThreshold:.125,edgeThresholdMin:.05,edgeSharpness:8};uniforms=new y({uFxaa:{value:/* @__PURE__ */ new Float32Array(4),type:`vec4<f32>`}});fragment=fa;constructor(t={}){let{edgeThreshold:n,edgeThresholdMin:r,edgeSharpness:i,...a}={...e.defaultOptions,...b(t)};super(a),this.edgeThreshold=n,this.edgeThresholdMin=r,this.edgeSharpness=i}get edgeThreshold(){return this.uniforms.uniforms.uFxaa[0]}set edgeThreshold(e){this.writeLane(this.uniforms,`uFxaa`,0,e)}get edgeThresholdMin(){return this.uniforms.uniforms.uFxaa[1]}set edgeThresholdMin(e){this.writeLane(this.uniforms,`uFxaa`,1,e)}get edgeSharpness(){return this.uniforms.uniforms.uFxaa[2]}set edgeSharpness(e){this.writeLane(this.uniforms,`uFxaa`,2,e)}};const ma={gpu:`
fn effect(uv: vec2<f32>) -> vec4<f32> {
  var velocity = sampleColor2(uv).xy * fx.uBlur.x;
  let pixels = length(velocity / viewTexel());
  if (pixels < 0.5) { return sampleColor(uv); }
  velocity = velocity * min(1.0, fx.uBlur.z / pixels);

  let fc = uv / texel();
  let offset = fract(52.9829189 * fract(dot(fc, vec2<f32>(0.06711056, 0.00583715))));
  let count = i32(fx.uBlur.y);
  var sum = vec4<f32>(0.0);
  for (var i = 0; i < count; i = i + 1) {
    let t = (f32(i) + offset) / fx.uBlur.y - 0.5;
    sum += sampleColor(uv - velocity * t);
  }
  return sum / fx.uBlur.y;
}
`,gl:`
vec4 effect(vec2 uv) {
  vec2 velocity = sampleColor2(uv).xy * uBlur.x;
  float pixels = length(velocity / viewTexel());
  if (pixels < 0.5) { return sampleColor(uv); }
  velocity *= min(1.0, uBlur.z / pixels);

  vec2 fc = uv / texel();
  float offset = fract(52.9829189 * fract(dot(fc, vec2(0.06711056, 0.00583715))));
  vec4 sum = vec4(0.0);
  for (int i = 0; i < int(uBlur.y); i++) {
    float t = (float(i) + offset) / uBlur.y - 0.5;
    sum += sampleColor(uv - velocity * t);
  }
  return sum / uBlur.y;
}
`};var ha=class e extends ue{static defaultOptions={intensity:.5,samples:12,maxLength:48};requiredOutputs=[on];uniforms=new y({uBlur:{value:/* @__PURE__ */ new Float32Array(4),type:`vec4<f32>`}});constructor(t={}){let{intensity:n,samples:r,maxLength:i,...a}={...e.defaultOptions,...b(t)};super(a),this.intensity=n,this.samples=r,this.maxLength=i}build(e,t){e.addPass(new A({renderer:t.renderer,label:`MotionBlurEffect`,fragment:ma,uniforms:this.uniforms,reads:{color:t.input,color2:e.getSceneOutput(on)},writes:t.output}))}get intensity(){return this.uniforms.uniforms.uBlur[0]}set intensity(e){this.writeLane(this.uniforms,`uBlur`,0,e)}get samples(){return this.uniforms.uniforms.uBlur[1]}set samples(e){this.writeLane(this.uniforms,`uBlur`,1,Math.max(1,Math.round(e)))}get maxLength(){return this.uniforms.uniforms.uBlur[2]}set maxLength(e){this.writeLane(this.uniforms,`uBlur`,2,e)}};const ga={name:`normalOutput`,outputs:{normal:`vec4<f32>`},gpu:{fragment:{end:`
  outputs.normal = vec4<f32>(normalize((camera.uViewMatrix * vec4<f32>(normal, 0.0)).xyz) * 0.5 + 0.5, 1.0);`}},gl:{fragment:{end:`
  outputs.normal = vec4(normalize((uViewMatrix * vec4(normal, 0.0)).xyz) * 0.5 + 0.5, 1.0);`}}},_a={name:`normal`,format:`rgba8unorm`,bits:{opaque:ga,transmission:ga}},va={gpu:`
  let dt = max(t, depthTexel());
  let pl = viewPos(uv - vec2<f32>(dt.x, 0.0));
  let pr = viewPos(uv + vec2<f32>(dt.x, 0.0));
  let pd = viewPos(uv - vec2<f32>(0.0, dt.y));
  let pu = viewPos(uv + vec2<f32>(0.0, dt.y));
  let ddx = select(pr - P, P - pl, abs(pl.z - P.z) < abs(pr.z - P.z));
  let ddy = select(pu - P, P - pd, abs(pd.z - P.z) < abs(pu.z - P.z));
  var N = normalize(cross(ddx, ddy));`,gl:`
  vec2 dt = max(t, depthTexel());
  vec3 pl = viewPos(uv - vec2(dt.x, 0.0));
  vec3 pr = viewPos(uv + vec2(dt.x, 0.0));
  vec3 pd = viewPos(uv - vec2(0.0, dt.y));
  vec3 pu = viewPos(uv + vec2(0.0, dt.y));
  vec3 ddx = abs(pl.z - P.z) < abs(pr.z - P.z) ? (P - pl) : (pr - P);
  vec3 ddy = abs(pd.z - P.z) < abs(pu.z - P.z) ? (P - pd) : (pu - P);
  vec3 N = normalize(cross(ddx, ddy));`},ya={gpu:`
  var N = normalize(sampleColor(uv).xyz * 2.0 - 1.0);`,gl:`
  vec3 N = normalize(sampleColor(uv).xyz * 2.0 - 1.0);`};function ba(e){return{gpu:`
fn packDepth(ao: f32, z: f32) -> vec4<f32> {
  let v = clamp(log(z / camera.uNearFar.x) / log(camera.uNearFar.y / camera.uNearFar.x), 0.0, 1.0) * 255.0;
  return vec4<f32>(ao, floor(v) / 255.0, fract(v), 1.0);
}
fn effect(uv: vec2<f32>) -> vec4<f32> {
  let d = sampleDepth(uv);
  if (d >= 1.0) { return vec4<f32>(1.0, 1.0, 0.0, 1.0); }

  let P = viewPos(uv);
  let fade = select(1.0, 1.0 - smoothstep(fx.uRange.z, fx.uRange.w, -P.z), fx.uRange.w > 0.0);
  if (fade <= 0.0) { return packDepth(1.0, -P.z); }
  let t = texel();
${e.gpu}
  if (dot(N, -P) < 0.0) { N = -N; }

  let fc = uv / t;
  let ign = fract(52.9829189 * fract(dot(fc, vec2<f32>(0.06711056, 0.00583715))));
  let rc = cos(ign * 6.2831853);
  let rs = sin(ign * 6.2831853);

  var up = vec3<f32>(0.0, 1.0, 0.0);
  if (abs(N.y) > 0.95) { up = vec3<f32>(1.0, 0.0, 0.0); }
  let tangent = normalize(cross(up, N));
  let bitangent = cross(N, tangent);

  let radius = fx.uParams.x;
  let bias = fx.uParams.y;
  let count = i32(fx.uRange.y);
  let scale = projectionScale();
  let axisUv = 0.5 - 0.5 * projectionShift();
  var occ = 0.0;
  for (var i = 0; i < count; i = i + 1) {
    let fi = f32(i);
    let ang = fi * 2.3999632;
    let r = sqrt((fi + 0.5) / fx.uRange.y);
    let cx = cos(ang) * r;
    let cy = sin(ang) * r;
    let dir = tangent * (cx * rc - cy * rs) + bitangent * (cx * rs + cy * rc) + N * sqrt(max(1.0 - r * r, 0.0));
    let samplePos = P + dir * (radius * (0.2 + 0.8 * fi / fx.uRange.y));

    let sUv = samplePos.xy * scale / (-samplePos.z) * 0.5 + axisUv;
    let sceneZ = -linearDepth(sampleDepth(sUv));
    let rangeCheck = 1.0 - smoothstep(0.0, fx.uRange.x, abs(P.z - sceneZ));
    occ += select(0.0, rangeCheck, sceneZ >= samplePos.z + bias);
  }
  occ = occ / fx.uRange.y;

  let ao = clamp(1.0 - occ * fx.uParams.z * fade, 0.0, 1.0);
  return packDepth(pow(ao, fx.uParams.w), -P.z);
}
`,gl:`
vec4 packDepth(float ao, float z) {
  float v = clamp(log(z / uNearFar.x) / log(uNearFar.y / uNearFar.x), 0.0, 1.0) * 255.0;
  return vec4(ao, floor(v) / 255.0, fract(v), 1.0);
}
vec4 effect(vec2 uv) {
  float d = sampleDepth(uv);
  if (d >= 1.0) { return vec4(1.0, 1.0, 0.0, 1.0); }

  vec3 P = viewPos(uv);
  float fade = uRange.w > 0.0 ? 1.0 - smoothstep(uRange.z, uRange.w, -P.z) : 1.0;
  if (fade <= 0.0) { return packDepth(1.0, -P.z); }
  vec2 t = texel();
${e.gl}
  if (dot(N, -P) < 0.0) { N = -N; }

  vec2 fc = uv / t;
  float ign = fract(52.9829189 * fract(dot(fc, vec2(0.06711056, 0.00583715))));
  float rc = cos(ign * 6.2831853);
  float rs = sin(ign * 6.2831853);

  vec3 up = abs(N.y) > 0.95 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0);
  vec3 tangent = normalize(cross(up, N));
  vec3 bitangent = cross(N, tangent);

  float radius = uParams.x;
  float bias = uParams.y;
  vec2 scale = projectionScale();
  vec2 axisUv = 0.5 - 0.5 * projectionShift();
  float occ = 0.0;
  for (int i = 0; i < int(uRange.y); i++) {
    float fi = float(i);
    float ang = fi * 2.3999632;
    float r = sqrt((fi + 0.5) / uRange.y);
    float cx = cos(ang) * r;
    float cy = sin(ang) * r;
    vec3 dir = tangent * (cx * rc - cy * rs) + bitangent * (cx * rs + cy * rc) + N * sqrt(max(1.0 - r * r, 0.0));
    vec3 samplePos = P + dir * (radius * (0.2 + 0.8 * fi / uRange.y));

    vec2 sUv = samplePos.xy * scale / (-samplePos.z) * 0.5 + axisUv;
    float sceneZ = -linearDepth(sampleDepth(sUv));
    float rangeCheck = 1.0 - smoothstep(0.0, uRange.x, abs(P.z - sceneZ));
    occ += sceneZ >= samplePos.z + bias ? rangeCheck : 0.0;
  }
  occ /= uRange.y;

  float ao = clamp(1.0 - occ * uParams.z * fade, 0.0, 1.0);
  return packDepth(pow(ao, uParams.w), -P.z);
}
`}}const xa=ba(va),Sa=ba(ya);function Ca(e){let t=e===`x`?`1.0, 0.0`:`0.0, 1.0`;return{gpu:`
fn effect(uv: vec2<f32>) -> vec4<f32> {
  let c = sampleColor(uv);
  let zc = c.g + c.b / 255.0;
  let sharpness = 10.0 * log(camera.uNearFar.y / camera.uNearFar.x);
  let stride = vec2<f32>(${t}) * texel() * fx.uBlur.x;
  var sum = c.r;
  var weight = 1.0;
  for (var i = -2; i <= 2; i = i + 1) {
    if (i == 0) { continue; }
    let s = sampleColor(uv + stride * f32(i));
    let w = max(1.0 - abs(s.g + s.b / 255.0 - zc) * sharpness, 0.0);
    sum += s.r * w;
    weight += w;
  }
  return vec4<f32>(sum / weight, c.g, c.b, 1.0);
}
`,gl:`
vec4 effect(vec2 uv) {
  vec4 c = sampleColor(uv);
  float zc = c.g + c.b / 255.0;
  float sharpness = 10.0 * log(uNearFar.y / uNearFar.x);
  vec2 stride = vec2(${t}) * texel() * uBlur.x;
  float sum = c.r;
  float weight = 1.0;
  for (int i = -2; i <= 2; i++) {
    if (i == 0) { continue; }
    vec4 s = sampleColor(uv + stride * float(i));
    float w = max(1.0 - abs(s.g + s.b / 255.0 - zc) * sharpness, 0.0);
    sum += s.r * w;
    weight += w;
  }
  return vec4(sum / weight, c.g, c.b, 1.0);
}
`}}const wa=Ca(`x`),Ta=Ca(`y`),Ea={gpu:`
fn effect(uv: vec2<f32>) -> vec4<f32> {
  let base = sampleColor(uv);
  return vec4<f32>(base.rgb * sampleColor2(uv).r, base.a);
}
`,gl:`
vec4 effect(vec2 uv) {
  vec4 base = sampleColor(uv);
  return vec4(base.rgb * sampleColor2(uv).r, base.a);
}
`};var Da=class e extends ue{static defaultOptions={radius:.35,intensity:.9,bias:.025,power:1.5,samples:16,blurStep:1.5,fadeDistance:null,resolution:`inherit`,sceneNormals:!1};requiredOutputs;_computeUniforms=new y({uParams:{value:/* @__PURE__ */ new Float32Array(4),type:`vec4<f32>`},uRange:{value:/* @__PURE__ */ new Float32Array(4),type:`vec4<f32>`}});_blurUniforms=new y({uBlur:{value:/* @__PURE__ */ new Float32Array(4),type:`vec4<f32>`}});_resolution;constructor(t={}){let{radius:n,maxDistance:r,intensity:i,bias:a,power:o,samples:s,blurStep:c,fadeDistance:l,resolution:u,sceneNormals:d,...f}={...e.defaultOptions,...b(t)};super(f),this._resolution=u,this.requiredOutputs=d?[_a]:void 0,this.radius=n,this.maxDistance=r??n*.65,this.intensity=i,this.bias=a,this.power=o,this.samples=s,this.blurStep=c,this.fadeDistance=l}build(e,t){let n=e.hasSceneOutput(_a),r=e.createColor({resolution:this._resolution,format:`rgba8unorm`,label:`ssaoAO`});e.addPass(new A({renderer:t.renderer,label:`ssao:compute`,fragment:n?Sa:xa,uniforms:this._computeUniforms,reads:{depth:e.sceneDepth,color:n?e.getSceneOutput(_a):void 0},writes:r}));let i=e.createColor({resolution:this._resolution,format:`rgba8unorm`,label:`ssaoBlurX`});e.addPass(new A({renderer:t.renderer,label:`ssao:blurX`,fragment:wa,uniforms:this._blurUniforms,reads:{color:r},writes:i}));let a=e.createColor({resolution:this._resolution,format:`rgba8unorm`,label:`ssaoBlur`});e.addPass(new A({renderer:t.renderer,label:`ssao:blurY`,fragment:Ta,uniforms:this._blurUniforms,reads:{color:i},writes:a})),e.addPass(new A({renderer:t.renderer,label:`ssao:merge`,fragment:Ea,reads:{color:t.input,color2:a},writes:t.output}))}get radius(){return this._computeUniforms.uniforms.uParams[0]}set radius(e){this.writeLane(this._computeUniforms,`uParams`,0,e)}get bias(){return this._computeUniforms.uniforms.uParams[1]}set bias(e){this.writeLane(this._computeUniforms,`uParams`,1,e)}get intensity(){return this._computeUniforms.uniforms.uParams[2]}set intensity(e){this.writeLane(this._computeUniforms,`uParams`,2,e)}get power(){return this._computeUniforms.uniforms.uParams[3]}set power(e){this.writeLane(this._computeUniforms,`uParams`,3,e)}get maxDistance(){return this._computeUniforms.uniforms.uRange[0]}set maxDistance(e){this.writeLane(this._computeUniforms,`uRange`,0,e)}get samples(){return this._computeUniforms.uniforms.uRange[1]}set samples(e){this.writeLane(this._computeUniforms,`uRange`,1,e)}get blurStep(){return this._blurUniforms.uniforms.uBlur[0]}set blurStep(e){this.writeLane(this._blurUniforms,`uBlur`,0,e)}get fadeDistance(){let e=this._computeUniforms.uniforms.uRange;return e[3]>0?[e[2],e[3]]:null}set fadeDistance(e){this.writeLane(this._computeUniforms,`uRange`,2,e?.[0]??0),this.writeLane(this._computeUniforms,`uRange`,3,e?.[1]??0)}},Oa=class e extends ue{static defaultOptions={stage:`afterToneMapping`,tint:0xffffff};uniforms=new y({uTint:{value:new Float32Array([1,1,1,1]),type:`vec4<f32>`}});fragment={gpu:`
fn effect(uv: vec2<f32>) -> vec4<f32> {
  return sampleColor(uv) * fx.uTint;
}
`,gl:`
vec4 effect(vec2 uv) {
  return sampleColor(uv) * uTint;
}
`};_tint=0;constructor(t={}){let{tint:n,...r}={...e.defaultOptions,...b(t)};super(r),this.tint=n}get tint(){return this._tint}set tint(e){let t=i.shared.setValue(e);this._tint=t.toNumber();let n=this.uniforms.uniforms.uTint;n[0]=t.red,n[1]=t.green,n[2]=t.blue,this.uniforms.update()}};const ka={name:`solidMesh`,overrideDefs:{SOLID_EXTRUDE:{type:`f32`,default:0},SOLID_R:{type:`f32`,default:0},SOLID_G:{type:`f32`,default:0},SOLID_B:{type:`f32`,default:0}},gpu:{vertex:{beforeTransform:`position = vec4<f32>(position.xyz + normalize(normal) * SOLID_EXTRUDE, 1.0);`},fragment:{end:`finalColor = vec3<f32>(SOLID_R, SOLID_G, SOLID_B); alpha = 1.0;`}},gl:{vertex:{beforeTransform:`position.xyz += normalize(normal) * SOLID_EXTRUDE;`},fragment:{end:`finalColor = vec3(SOLID_R, SOLID_G, SOLID_B); alpha = 1.0;`}}};function Aa(e={}){let t=i.shared.setValue(e.color??0);return{bitsGpu:[ka],bitsGl:[ka],overrides:{SOLID_EXTRUDE:e.extrude??0,SOLID_R:t.red,SOLID_G:t.green,SOLID_B:t.blue}}}var ja=class e extends ae{static defaultOptions={width:.03,color:0,stage:`afterOpaque`,description:`Draws expanded back faces around opted-in meshes as an ink outline.`};constructor(t={}){let{width:n,color:r,...i}={...e.defaultOptions,...b(t)},a=new h;a.depthTest=!0,a.culling=!0,a.clockwiseFrontFace=!0,a.blend=!1,super({...i,name:`outline`,level:`shape`,descriptor:{shaderDescriptor:Aa({color:r,extrude:n}),state:a}})}};const Ma=new j().set(-1,0,0,0,0,1,0,0,0,0,-1,0,0,0,0,1),Na=new j,Pa=new j,Fa=new j,Ia=new j,La=new F,Ra=new F;function za(e,t,n,r=new j){return Na.getInverse(e),Pa.multiplyMatrices(Na,n),Fa.multiplyMatrices(Ma,Pa),r.multiplyMatrices(t,Fa)}function Ba(e,t,n=new ce,r=.001){return La.setFromMatrixColumn(e,2).normalize(),e.extractPosition(Ra),n.setFromNormalAndCoplanarPoint(La,Ra),Ia.getInverse(t),n.applyMatrix4(Ia),n.constant-=r,n}var Va=class extends fe{_shouldDraw;constructor(e){super(e),this._shouldDraw=e.shouldDraw}condition(e){return this._shouldDraw(e)&&super.condition(e)}},Ha=class extends se{stage=`beforeOpaque`;camera;entry;exit;texture;_clipPlane=new ce;_decidedFor=null;_drawThisFrame=!1;constructor(e){super(e),this.entry=e.entry,this.exit=e.exit,this.texture=e.texture,this.camera=new ee({renderTexture:e.texture}),this.camera.clippingPlane=this._clipPlane,e.entry.addChild(this.camera)}build(e,t){let{renderer:n}=t,r=this.camera,i=e=>this._shouldDraw(e);e.addPass(new Va({renderer:n,name:`opaque`,sort:`key`,camera:r,shouldDraw:i})),e.addPass(new Va({renderer:n,name:`transparent`,sort:`distance`,camera:r,shouldDraw:i}))}_shouldDraw(e){if(this._decidedFor===e)return this._drawThisFrame;this._decidedFor=e;let t=this.entry,n=e.view3d.camera,r=t.worldTransform.elements,i=n.worldTransform.elements,a=r[8]*(i[12]-r[12])+r[9]*(i[13]-r[13])+r[10]*(i[14]-r[14])>0;return this._drawThisFrame=t.worldVisible!==0&&a&&n.frustum.intersectsSphere(t.boundingSphere),this._drawThisFrame&&this._poseCamera(e),this._drawThisFrame}_poseCamera(e){let t=e.view3d.camera,n=this.camera;n.mode=t.mode,n.fov=t.fov,n.zoom=t.zoom,n.near=t.near,n.far=t.far,n.orthographicSize=t.orthographicSize,n.viewOffset.copyFrom(t.viewOffset),za(this.entry.worldTransform,this.exit.worldTransform,t.worldTransform,n.worldTransform),Ba(this.exit.worldTransform,n.worldTransform,this._clipPlane)}destroy(){this.camera.destroy()}},Ua=class e extends ae{static defaultOptions={color:65280,stage:`afterTransparent`,description:`Draws opted-in geometry as lines for wireframe inspection.`};constructor(t={}){let{color:n,...r}={...e.defaultOptions,...b(t)},i=new h;i.depthTest=!1,i.culling=!1,i.blend=!1,super({...r,name:`wireframe`,level:`shape`,descriptor:{shaderDescriptor:Aa({color:n}),state:i,topology:`line-list`}})}};const Wa=new d;var Ga=class extends se{stage=`afterTransparent`;requiredOutputs;texture;output;constructor(e){super(e);let{output:t}=e;if(t.format.includes(`int`))throw Error(`ExtractPass: '${t.name}' is ${t.format}, and the copy samples it as floats. Copy an integer output in a pass of your own, with a fragment that loads it.`);this.output=t,this.requiredOutputs=[t],this.texture=f.create({width:1,height:1,format:t.format,label:`extract:${t.name}`,dynamic:!0})}build(e,t){e.addPass(new A({renderer:t.renderer,label:`extract:${this.output.name}`,fragment:Ie,reads:{color:e.getSceneOutput(this.output)},writes:e.importColor(t=>this._fit(e,t))}))}destroy(){this.texture.destroy(!0)}_fit(e,t){let{width:n,height:r}=e.sceneViewport(t,Wa),i=e.resolution,a=this.texture.source;return(a.pixelWidth!==n||a.pixelHeight!==r||a.resolution!==i)&&(a.resize(n/i,r/i,i),this.texture.update()),this.texture}};export{xi as ABSENT,Mi as AS_F32,Fi as AS_FRAME,Ii as AS_PACKED,Ni as AS_TINT,Pi as AS_UNORM8,Fr as BLADE_TEXTURE_WIDTH,oa as BloomEffect,mi as BoxShape,zr as CHUNK_TEXTURE_WIDTH,Si as CONSTANT,hi as ConeShape,st as DepthMapViewer,da as DepthOfFieldEffect,Ga as ExtractPass,Ze as FPSCamera,Oi as FROM_CLOCK,ji as FROM_FRAME,Ai as FROM_PACKED,Di as FROM_SPREAD,ki as FROM_VELOCITY,Ei as FROM_ZERO,wi as FUNCTION,pa as FxaaEffect,_t as GRAPH_DEBUG_RECORDING_VERSION,bt as GRAPH_DEBUG_SNAPSHOT_VERSION,Ur as GRASS_COVERAGE,ei as GRASS_CULL_BYTES,Hr as GRASS_FADE_END,Vr as GRASS_GUST,Br as GRASS_LEAN,ft as GeometryThumbnailGenerator,Vn as GizmoHandles,Zt as GraphDebugOverlay,vt as GraphDebugRecording,$r as GrassAdaptorGl,ai as GrassAdaptorGpu,ti as GrassCullStateGpu,oi as GrassPipe,ha as MotionBlurEffect,ot as OrbitCamera,ja as OutlinePass,Ci as PAIR,$i as ParticleSystem3D,gi as PointShape,Va as PortalFeedPass,ui as PortalMaterial,Ha as PortalPass,qt as RenderGraphDebugger,yn as RibbonGeometry,_i as SphereShape,Da as SsaoEffect,Oa as TintEffect,pi as ToonMaterial,Pr as TransformGizmo,cn as VelocityViewer,Ua as WireframePass,Li as ZERO3,Lr as buildGrassBlades,xt as captureGraphDebugSnapshot,Ri as componentsOf,Rr as createGrassBladeGeometry,bi as deriveSetup,si as dissolveBit,Bi as generateSpawn,Ji as generateSpawnBurst,Wi as generateSpawnPolyfill,ci as glossBit,Zr as grassBitsGl,Xr as grassBitsGpu,Qr as grassInputs,Ti as kindOf,Ir as layOutGrassField,za as mirrorCameraThroughPortal,bn as noExposureBit,_a as normalOutput,ga as normalOutputBit,fr as pickGizmoHandle,li as portalBit,Ba as portalExitClipPlane,mn as ribbonBits,yi as sampleSpread,Aa as solidMeshDescriptor,qi as spawnSignature,zi as storeFor,fi as toonLightingBit,di as toonMaterialBit,an as velocityBit,on as velocityOutput,X as writeSpread};
//# sourceMappingURL=pixijs-3d-extras.min.mjs.map