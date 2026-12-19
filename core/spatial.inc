Layer lastLayer;
U32 lastSeed;
int frame;
static V Cross3(V a,V b) {
    return P(a.Y*b.Z-a.Z*b.Y,a.Z*b.X-a.X*b.Z,a.X*b.Y-a.Y*b.X);
}
static V Unit(V a) {return a*(1.0f/Root(a.Dot(a)+0.00000001f));}
static float Mix1(float a,float b,float f){return a+(b-a)*f;}
static float Noise3(V p,U32 seed) {
    // Inputs stay in [-32,32]. Offset before integer conversion for floor.
    float x=p.X+40.0f,y=p.Y+40.0f,z=p.Z+40.0f;
    U32 k=seed+(U32)x+97u*(U32)y+9409u*(U32)z;
    float u=Fade(x-(int)x),v=Fade(y-(int)y),w=Fade(z-(int)z);
    float a=Mix1(Mix1(R(k),R(k+1u),u),Mix1(R(k+97u),R(k+98u),u),v);
    k+=9409u;
    return Mix1(a,Mix1(Mix1(R(k),R(k+1u),u),Mix1(R(k+97u),R(k+98u),u),v),w);
}
static V Origin(Layer l,float t) {
    t=Clamp01(t);
    float d=1.0f-t;
    return P(d*l.Radius,0.0f,d*l.Height+l.Offset-0.5f*l.Gravity*l.Life*l.Life*t*d);
}
void Mesh(Layer l,U32 seed) {
    // Six charts of the same sphere. The shared edges use exactly the same
    // coordinates, including the displacement and both material fields.
    for(int face=0;face<6;face++) for(int j=0;j<=16;j++) for(int i=0;i<=16;i++) {
        float x=i*0.125f-1.0f,y=j*0.125f-1.0f;
        V d=face==0?P(1,x,y):face==1?P(-1,-x,y):face==2?P(-x,1,y):
            face==3?P(x,-1,y):face==4?P(x,y,1):P(x,-y,-1);
        d=Unit(d);
        float n=Noise3(d*1.8f,seed);
        float m=Noise3(d*4.5f,seed+1327u);
        float h=Noise3(d*10.0f,seed+517u);
        float jagged=0.82f*(n-0.5f)+0.28f*(m-0.5f)+0.115f*(h-0.5f);
        int k=face*289+j*17+i;
        pos[k]=P(d.X*1.08f,d.Y*0.94f,d.Z)*(1.0f+l.Spread*jagged);
        born[k]=Noise3(d*2.75f,seed+87u)+0.15f*(h-0.5f);
        temp[k]=Noise3(d*3.8f,seed+267u)+0.14f*(m-0.5f);
    }
}
void Sort(int i,float depth){
    int bucket=(int)(255.0f*Clamp01(0.5f+depth));
    next[i]=head[bucket];head[bucket]=i;
}
static int Corner(int i) {return (i/256)*289+((i%256)/16)*17+i%16;}
void Rotate(Layer l,float t,int n) {
    float a=6.28318530718f*t*l.Turns;
    float ca=Cos(a),sa=Sin(a),cb=Cos(0.73f*a),sb=Sin(0.73f*a);
    for(int i=0;i<n;i++) {
        V p=pos[i];
        float x=ca*p.X-sa*p.Z;
        world[i]=P(x*cb-p.Y*sb,x*sb+p.Y*cb,sa*p.X+ca*p.Z);
    }
}
void Spin(Layer l,float t,V eye) {
    Rotate(l,t,1734);
    for(int i=0;i<RuntimeLimits.RockQuads;i++) {
        int k=Corner(i);
        V sum=world[k]+world[k+1]+world[k+17]+world[k+18];
        Sort(i,0.078f*sum.Dot(eye));
    }
}
Vertex RockVertex(int k,V origin,Layer l,V tint,float style) {
    if(Mode(l)>=RuntimeLimits.RockShaderBase) {
        V p=pos[k];
        return Point(origin+world[k]*l.Size,p.X,p.Y,P(.5f+.25f*p.Z,tint.Y,tint.Z),l.Glow,style);
    }
    return Point(origin+world[k]*l.Size,born[k],temp[k],tint,l.Glow,style);
}
// Particle-in-cell gas. Trilinear scatter and gather, temperature buoyancy
// and a pressure projection on an 18^3 grid. Positions are in source radii.
static int Cell(V p) {
    if(p.X<1||p.X>=16||p.Y<1||p.Y>=16||p.Z<1||p.Z>=16) return -1;
    return (int)p.X+18*(int)p.Y+324*(int)p.Z;
}
static float Basis(V g,int corner) {
    float x=g.X-(int)g.X,y=g.Y-(int)g.Y,z=g.Z-(int)g.Z;
    return ((corner&1)==0?1.0f-x:x)*((corner&2)==0?1.0f-y:y)*((corner&4)==0?1.0f-z:z);
}
static int Neighbor(int k,int j) {return k+(j&1)+(j&2)*9+(j&4)*81;}
static V GridPos(V point,V center) {
    return (point-center)*1.27f+P(8.5f,8.5f,5.4f);
}
void ProjectGrid() {
    for(int k=0;k<5832;k++) {
        if(weight[k]>0.00001f) {
            float inv=1.0f/weight[k];
            grid[k]=grid[k]*inv+P(0,0,0.47f*heat[k]*inv);
        }
    }
    for(int z=1;z<17;z++) for(int y=1;y<17;y++) for(int x=1;x<17;x++) {
        int k=x+18*y+324*z;
        divergence[k]=0.5f*(grid[k+1].X-grid[k-1].X+grid[k+18].Y-grid[k-18].Y+grid[k+324].Z-grid[k-324].Z);
    }
    for(int pass=0;pass<5;pass++) {
        for(int z=1;z<17;z++) for(int y=1;y<17;y++) for(int x=1;x<17;x++) {
            int k=x+18*y+324*z;
            pressure[k]=(pressure[k+1]+pressure[k-1]+pressure[k+18]+pressure[k-18]+pressure[k+324]+pressure[k-324]-divergence[k])/6.0f;
        }
    }
    for(int z=1;z<17;z++) for(int y=1;y<17;y++) for(int x=1;x<17;x++) {
        int k=x+18*y+324*z;
        grid[k]=grid[k]-P(pressure[k+1]-pressure[k-1],pressure[k+18]-pressure[k-18],pressure[k+324]-pressure[k-324])*0.5f;
    }
}
void ResetGas(Layer l,U32 seed) {
    frame=0;
    for(int i=0;i<l.Count;i++) {
        U32 id=seed+13u*(U32)i;
        born[i]=R(id)*(Mode(l)==ShapeId.Dust?0.072f:Mode(l)==ShapeId.Star?0.145f:0.96f);
        pos[i]=P(0,0,0);prev[i]=P(0,0,0);velocity[i]=P(0,0,0);
        temp[i]=0.0f;
    }
}
void Step(Layer l,U32 seed) {
    float t=(frame+1)/96.0f;
    V center=Origin(l,t)*(1.0f/l.Size);
    bool dust=Mode(l)==ShapeId.Dust;
    bool blast=Mode(l)==ShapeId.Star||dust;
    for(int k=0;k<5832;k++) {
        weight[k]=0;heat[k]=0;pressure[k]=0;grid[k]=P(0,0,0);
    }
    for(int i=0;i<l.Count;i++) {
        if(t<born[i]) continue;
        U32 id=seed+13u*(U32)i;
        if(frame/96.0f<=born[i]) {
            float a=R(id+1u)*6.28318530718f,h=R(id+2u)*2.0f-1.0f;
            float circle=Root(1.0f-h*h);
            V n=P(circle*Cos(a),circle*Sin(a),h);
            float speed=(blast?15.5f:2.85f)*(0.4f+1.4f*l.Spread)*(0.35f+R(id+3u));
            if(dust) {
                // A thin non-uniform ring near the contact, gradually curling up.
                float speedBand=0.89f+0.13f*Cos(6.0f*a)+0.065f*Sin(13.0f*a);
                n=Unit(P(Cos(a),Sin(a),0.012f+0.038f*h));
                speed=(31.0f+38.5f*l.Spread)*(0.62f+0.40f*R(id+3u))*speedBand;
            } else if(blast&&l.Detail>0.0f) {
                // A handful of coherent plumes, with faster ejecta and a
                // cooler ground-hugging base, break radial symmetry.
                U32 tag=seed+151u*(U32)(i%9);
                float az=6.2831853f*R(tag+17u);
                float lift=R(tag+21u);
                V dir=Unit(P(Cos(az),Sin(az),2.9f*lift*lift-.21f));
                float groupMix=Clamp01(.68f*l.Detail)*(.63f+.37f*l.Spread);
                n=Unit(n*(1.0f-groupMix)+dir*groupMix);
                speed*=.62f+.83f*R(tag+11u);
            }
            if(Mode(l)==ShapeId.Spark && i%5==0) speed*=4.5f;
            pos[i]=Origin(l,born[i])*(1.0f/l.Size)+n*((blast?0.46f:1.0f)*Root(R(id+4u)));
            velocity[i]=n*speed+P(0,0,dust?0.6f:blast?2.4f:Mode(l)==ShapeId.Shard?13.0f:0.4f);
            temp[i]=0.73f+0.45f*R(id+5u);
            if(dust) temp[i]=0.0f;
            else if(blast&&l.Detail>0.0f) temp[i]*=.67f+.49f*R(seed+151u*(U32)(i%9)+12u);
        }
        prev[i]=pos[i];
        V g=GridPos(pos[i],center);
        int k=Cell(g);
        if(k<0) continue;
        for(int j=0;j<8;j++) {
            int q=Neighbor(k,j);
            float w=Basis(g,j);
            weight[q]+=w;
            grid[q]=grid[q]+velocity[i]*w;
            heat[q]+=w*temp[i];
        }
    }
    ProjectGrid();
    for(int i=0;i<l.Count;i++) {
        if(t<born[i]) continue;
        V p=pos[i]-center,g=GridPos(pos[i],center);
        int k=Cell(g);
        V vel=velocity[i];
        float age=t-born[i];
        if(k>=0) {
            V drift=P(0,0,0);
            float thermal=0;
            for(int j=0;j<8;j++) {
                int q=Neighbor(k,j);
                float w=Basis(g,j);
                drift=drift+grid[q]*w;
                thermal+=w*heat[q]/(weight[q]+0.00001f);
            }
            float f=dust?0.025f+0.19f*Fade(age*3.3f):blast?0.065f+0.35f*Fade(age*4.0f):0.26f;
            if(Mode(l)==ShapeId.Spark && i%5==0) f=0.042f;
            vel=vel+(drift-vel)*f;
            temp[i]=Mix1(temp[i],thermal,0.025f);
        }
        // Bounded, divergence-free small scale forcing and axial swirl.
        float phase=t*7.0f;
        V curl=P(Sin(1.95f*p.Y+phase)+Cos(p.Z*2.1f-phase),
                 Sin(1.8f*p.Z-phase)+Cos(2.24f*p.X+phase),Sin(2.1f*p.X-phase)+Cos(1.87f*p.Y));
        float spin=l.Turns*0.085f/(1.0f+0.16f*p.Dot(p));
        vel=vel*(blast?0.981f:0.975f)+curl*(0.04f+0.11f*l.Spread)+P(-p.Y*spin,p.X*spin,0.14f*temp[i]);
        if(dust) {
            float brake=1.0f-0.036f*Fade(age*4.5f);
            vel=P(vel.X*brake,vel.Y*brake,0.92f*vel.Z+0.12f*Fade(age*7.0f));
        }
        pos[i]=pos[i]+vel*(1.0f/96.0f);
        if(l.Obstacle>0.0f&&t<=1.0f) {
            // Project smoke out of the solid and preserve tangential flow.
            float r=l.Obstacle/l.Size;
            V radial=pos[i]-center;
            if(radial.Dot(radial)<r*r) {
                V axis=Unit(radial);
                V drift=(center-Origin(l,t-1.0f/96.0f)*(1.0f/l.Size))*96.0f;
                V wind=vel-drift;
                float inward=wind.Dot(axis);
                if(inward<0) vel=vel-axis*inward;
                pos[i]=center+axis*r;
            }
        }
        if(blast&&l.Offset>=0.0f&&pos[i].Z<0.0f) {
            pos[i]=P(pos[i].X,pos[i].Y,-pos[i].Z*0.3f);
            V outward=Unit(P(p.X,p.Y,0));
            vel=P(vel.X,vel.Y,Abs(vel.Z)*0.32f)+outward*(Abs(vel.Z)*0.34f);
        }
        velocity[i]=vel;
        temp[i]*=blast?0.975f:0.969f;
    }
    frame++;
}
// Directional diffuse, a soft grazing reflection and a fading point light.
// Mesh brightness is encoded below 61 to keep adjacent material IDs disjoint.
static float SurfaceLight(LightRig rig,V normal,V eye,V point,float time) {
    V sun=P(rig.X,rig.Y,rig.Z);
    float facing=1.0f-Clamp01(Abs(normal.Dot(eye)));
    float facing2=facing*facing;
    float spec=Clamp01(normal.Dot(Unit(sun+eye)));
    spec=spec*spec;spec=spec*spec;spec=spec*spec;spec=spec*spec;
    float brightness=0.086f*rig.Fill+rig.Key*(0.64f*Clamp01(normal.Dot(sun))+0.25f*spec)
        +0.36f*rig.Rim*facing2*facing;
    if(rig.Power>0.0f) {
        V ray=P(rig.Px,rig.Py,rig.Pz)-point;
        float q=Clamp01(1.0f-ray.Dot(ray)/(rig.Reach*rig.Reach));
        float power=rig.Power*(0.68f+0.32f*Cos(6.2831853f*rig.Pulse*time));
        brightness+=power*q*q*Clamp01(normal.Dot(Unit(ray)));
    }
    return Clamp01(brightness/(0.84f+brightness*0.68f))*0.99f;
}
RENDER_SIGNATURE {
    float sceneTime=time;
    float rawT=Clamp01((time-l.Delay)/l.Life);
    ANIMATE_LAYER
    int count=Path(l)==MotionId.Rock?(l.MeshFaces>0?l.MeshFaces:RuntimeLimits.RockQuads):Path(l)==MotionId.Debris?8*l.Count:l.Count;
    if(l.Count==0) return;
    float t=(time-l.Delay)/l.Life;
    float linger=Path(l)==MotionId.Volume?l.Linger:0.0f;
    if(t<0||time>=l.Delay+l.Life+linger) {
        Vertex empty=Point(P(0,0,0),0,0,P(0,0,0),0,0);
        for(int i=0;i<count;i++) Emit(empty,empty,empty,empty);
        return;
    }
    if(t>1.0f&&linger>0.0f) t=1.0f+.44f*Clamp01((time-l.Delay-l.Life)/linger);
    if(Path(l)==MotionId.Debris) {
        // Tumbled octahedral fragments. Analytic ballistic segments make
        // arbitrary seeks identical to playing forward at any frame rate.
        for(int i=0;i<l.Count;i++) {
            U32 id=seed+(U32)i*23u;
            float start=.095f*l.Spread*R(id);
            float age=Clamp01((t-start)/(1.0f-start));
            float a=6.2831853f*R(id+1u);
            float r=R(id+2u);
            float size=l.Size*(.31f+1.07f*r*r)*Fade(age*37.0f)*Fade((1.0f-age)*4.3f);
            float g=Abs(l.Gravity)+.01f;
            float s=age*l.Life;
            float speed=l.Radius*(1.0f+l.Spread*(1.4f*R(id+3u)-.87f))/l.Life;
            float z0=l.Offset<0?0:l.Offset;
            float peak=Abs(l.Height)*(1.0f-l.Spread*.91f*R(id+4u));
            float vz=l.Gravity<0?Root(2.0f*g*peak):peak/l.Life;
            float horizontal=0;
            float spin=0;
            float z=z0;
            for(int k=0;k<4;k++) {
                float hit=l.Gravity<0?(vz+Root(vz*vz+2.0f*g*z0))/g:l.Life;
                float dt=hit<s?hit:s;
                z=z0+vz*dt+.5f*l.Gravity*dt*dt;
                horizontal+=dt*speed;
                spin+=dt/(1.0f+(float)k*.59f);
                if(s<=hit) break;
                s-=hit;speed*=.64f;
                vz=Abs(vz-g*hit)*(.27f+.14f*R(id+5u));
                z0=0;z=0;
            }
            V center=P(horizontal*Cos(a),horizontal*Sin(a),z+size*.62f);
            float turn=6.2831853f*(R(id+6u)+l.Turns*spin*(.55f+1.42f*R(id+7u))/l.Life);
            V ex=P(Cos(a),Sin(a),0),ey=P(-Sin(a),Cos(a),0),ez=P(0,0,1);
            V axis=ex*Cos(turn)+ez*Sin(turn);
            V normal=ez*Cos(turn)-ex*Sin(turn);
            float roll=.68f*turn;
            V bx=axis*(size*(.52f+R(id+8u)));
            V by=(ey*Cos(roll)+normal*Sin(roll))*(size*(.42f+.53f*R(id+9u)));
            V bz=(normal*Cos(roll)-ey*Sin(roll))*(size*(.57f+.88f*R(id+10u)));
            V tint=l.Start*(1.0f-age)+l.End*age;
            float energy=.003f+l.Glow*(.37f+.9f*R(id+11u))*(1.0f-age)*(1.0f-age);
            for(int face=0;face<8;face++) {
                float u=(face&1)==0?1.0f:-1.0f,v=(face&2)==0?1.0f:-1.0f,w=(face&4)==0?1.0f:-1.0f;
                V x=bx*u,y=by*v,top=bz*w;
                V outDir=Unit(Cross3(y-x,top-x)*(u*v*w));
                float key=.14f+.56f*Clamp01(outDir.Z*.88f-.37f*outDir.Y+.24f*outDir.X);
                float bounce=.24f*Fade((1.0f-age)*2.8f)*Clamp01(-outDir.Dot(ex));
                float style=60.0f+key+bounce;
                if(l.Lights.Reach>0.0f) style=60.0f+SurfaceLight(l.Lights,outDir,Cross3(up,right),center+(x+y+top)*0.33333f,sceneTime);
                Vertex A=Point(center+x,.23f+.025f*u,.44f,tint,energy,style);
                Vertex B=Point(center+y,.61f+.12f*v,.23f,tint,energy,style);
                Vertex C=Point(center+top,.69f+.08f*w,.79f,tint,energy,style);
                Emit(A,B,C,C);
            }
        }
        return;
    }
    if(Path(l)==MotionId.Rock&&l.MeshFaces>0) {
        // Imported triangle positions are normalized once on import. Use the
        // same spin, path, material, lighting and paint order as a rock.
        valid=false;
        for(int i=0;i<256;i++) head[i]=-1;
        V modelEye=Cross3(up,right),modelOrigin=Origin(l,t);
        for(int i=0;i<l.MeshSize;i++) {
            V p=P(l.MeshPoints[3*i],l.MeshPoints[3*i+1],l.MeshPoints[3*i+2]);
            pos[i]=p;
            born[i]=Noise3(p*2.75f,seed+87u);
            temp[i]=Noise3(p*3.8f,seed+267u);
        }
        Rotate(l,t,l.MeshSize);
        for(int i=0;i<l.MeshFaces;i++) {
            int a=l.MeshIndices[3*i],b=l.MeshIndices[3*i+1],c=l.MeshIndices[3*i+2];
            if(a<0||b<0||c<0||a>=l.MeshSize||b>=l.MeshSize||c>=l.MeshSize) continue;
            Sort(i,0.16f*(world[a]+world[b]+world[c]).Dot(modelEye));
        }
        V baseTint=l.Start*(1.0f-t)+l.End*t;
        float materialTime=l.Curve(ChannelId.Color,rawT,t);
        V sunDir=Unit(P(0.38f,-0.51f,0.84f));
        for(int bin=0;bin<256;bin++) for(int face=head[bin];face>=0;face=next[face]) {
            int a=l.MeshIndices[3*face],b=l.MeshIndices[3*face+1],c=l.MeshIndices[3*face+2];
            V normal=Unit(Cross3(world[b]-world[a],world[c]-world[a]));
            float diffuse=0.07f+0.56f*Clamp01(normal.Dot(sunDir))+0.22f*(1.0f-Abs(normal.Dot(modelEye)));
            if(l.Lights.Reach>0.0f) {
                V samplePoint=modelOrigin+(world[a]+world[b]+world[c])*(l.Size/3.0f);
                diffuse=SurfaceLight(l.Lights,normal,modelEye,samplePoint,sceneTime);
            }
            float material=Mode(l)>=RuntimeLimits.RockShaderBase?16.0f+(Mode(l)-RuntimeLimits.RockShaderBase)+0.875f*Clamp01(t):60.0f+diffuse;
            V color=Mode(l)>=RuntimeLimits.RockShaderBase?P(0,diffuse,materialTime):baseTint;
            Vertex last=RockVertex(c,modelOrigin,l,color,material);
            Emit(RockVertex(a,modelOrigin,l,color,material),RockVertex(b,modelOrigin,l,color,material),last,last);
        }
        return;
    }
    bool reset=!valid||seed!=lastSeed||Path(lastLayer)!=Path(l)||lastLayer.Spread!=l.Spread||
        Mode(lastLayer)!=Mode(l)||lastLayer.Count!=l.Count||lastLayer.Size!=l.Size||
        lastLayer.Turns!=l.Turns||lastLayer.Radius!=l.Radius||lastLayer.Height!=l.Height||
        lastLayer.Offset!=l.Offset||lastLayer.Life!=l.Life||lastLayer.Gravity!=l.Gravity||
        lastLayer.Detail!=l.Detail||lastLayer.Obstacle!=l.Obstacle;
    lastLayer=l;lastSeed=seed;valid=true;
    for(int i=0;i<256;i++) head[i]=-1;
    V eye=Cross3(up,right),origin=Origin(l,t);
    if(Path(l)==MotionId.Rock) {
        if(reset) Mesh(l,seed);
        Spin(l,t,eye);
        V tint=l.Start*(1.0f-t)+l.End*t;
        float tintTime=l.Curve(ChannelId.Color,rawT,t);
        V sun=Unit(P(0.38f,-0.51f,0.84f));
        for(int b=0;b<256;b++) for(int i=head[b];i>=0;i=next[i]) {
            int k=Corner(i);
            V normal=Unit(Cross3(world[k+18]-world[k],world[k+17]-world[k+1]));
            float light=0.07f+0.56f*Clamp01(normal.Dot(sun))+0.22f*(1.0f-Abs(normal.Dot(eye)));
            if(l.Lights.Reach>0.0f) {
                V point=origin+(world[k]+world[k+18])*(l.Size*0.5f);
                light=SurfaceLight(l.Lights,normal,eye,point,sceneTime);
            }
            float style=60.0f+light;
            if(Mode(l)>=RuntimeLimits.RockShaderBase) {
                tint=P(0,light,tintTime);
                style=16.0f+(Mode(l)-RuntimeLimits.RockShaderBase)+0.875f*Clamp01(t);
            }
            Emit(RockVertex(k,origin,l,tint,style),RockVertex(k+1,origin,l,tint,style),
                 RockVertex(k+18,origin,l,tint,style),RockVertex(k+17,origin,l,tint,style));
        }
        return;
    }
    int target=1+(int)(t*96.0f);
    if(reset||target<frame) ResetGas(l,seed);
    while(frame<target) Step(l,seed);
    float f=t*96.0f-(target-1);
    for(int i=0;i<count;i++) {
        world[i]=(prev[i]*(1.0f-f)+pos[i]*f)*l.Size;
        Sort(i,(world[i]-origin).Dot(eye)/(l.Size*16.0f));
    }
    bool dust=Mode(l)==ShapeId.Dust;
    bool blast=Mode(l)==ShapeId.Star||dust;
    float scale=Root(1000.0f/(float)count);
    for(int b=0;b<256;b++) for(int i=head[b];i>=0;i=next[i]) {
        float age=t-born[i];
        if(age<=0.0f) {
            Vertex empty=Point(P(0,0,0),0,0,P(0,0,0),0,0);
            Emit(empty,empty,empty,empty);
            continue;
        }
        float heatNow=Mode(l)==ShapeId.Mist||dust?0.0f:Clamp01(l.Thermal*temp[i]*(1.0f+(1.0f-f)*(blast?0.025f:0.031f)));
        float decay=Fade(age*55.0f)*Fade(((linger>0?1.44f:1.0f)-t)*(Mode(l)==ShapeId.Spark?14.0f:5.0f))*(blast?1.0f:Fade((0.56f-age)*3.5f));
        float w=(blast?0.29f+0.86f*age:0.30f+0.82f*age)*(0.8f+0.5f*R(seed+13u*(U32)i+7u));
        w*=0.74f+0.26f*scale;
        float opacity=Clamp01(decay*(blast?0.49f:0.54f)*scale/(0.55f+w*w));
        V tint=l.Start*heatNow+l.End*(1.0f-heatNow);
        V c=world[i],dx=right*(l.Scale*l.Size*w),dy=up*(l.Scale*l.Size*w);
        if(Mode(l)==ShapeId.Spark && i%5==0) {
            float s=l.Scale*l.Size*(0.022f+0.035f*R(seed+(U32)i+548u));
            V axis=Unit(velocity[i]+P(0.04f,0.0f,0.0f));
            V tangent=Unit(right*axis.Dot(right)+up*axis.Dot(up));
            V across=Cross3(eye,tangent);
            dx=across*s;dy=tangent*(s*(1.7f+4.8f*heatNow));
            float light=l.Glow*1.65f*decay;
            Emit(Point(c-dx-dy,-1,-1,tint,light,0),Point(c+dx-dy,1,-1,tint,light,0),
                 Point(c+dx+dy,1,1,tint,light,0),Point(c-dx+dy,-1,1,tint,light,0));
            continue;
        }
        float style=61.0f+heatNow*0.875f;
        float energy=opacity*l.Glow;
        Emit(Point(c-dx-dy,-1,-1,tint,energy,style),Point(c+dx-dy,1,-1,tint,energy,style),
             Point(c+dx+dy,1,1,tint,energy,style),Point(c-dx+dy,-1,1,tint,energy,style));
    }
}
