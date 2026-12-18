        // Every sample starts at the particle's own birth. Fixed steps and
        // interpolation keep scrubbing and eight-segment trails on one path.
        static V Deflect(V v,V n,ForceField f) {
            float speed=v.Dot(n);
            if(speed>=0.0f) return v;
            float restitution=speed<-6.0f?f.Bounce:0.0f;
            return (v-n*speed)*(1.0f-f.Friction)-n*(speed*restitution);
        }
        static V Outside(V p,V center,ForceField f) {
            V d=p-center;
            float radius2=f.Sphere*f.Sphere;
            if(f.Sphere>0.0f&&d.Dot(d)<radius2) {
                float r=Root(d.Dot(d));
                p=center+(r>0.0001f?d*(f.Sphere/r):XYZ(0.0f,0.0f,f.Sphere));
            }
            if(f.Ground>0.0f&&p.Z<f.FloorZ) {
                p.Z=f.FloorZ;
                d=p-center;
                float planar=d.X*d.X+d.Y*d.Y,limit=radius2-d.Z*d.Z;
                if(planar<limit) {
                    float radius=Root(limit);
                    V axis=planar>0.00001f?XYZ(d.X,d.Y,0.0f)*(1.0f/Root(planar)):XYZ(1.0f,0.0f,0.0f);
                    p=XYZ(center.X,center.Y,f.FloorZ)+axis*radius;
                }
            }
            return p;
        }
        static V CollisionCross(V a,V b) {
            return XYZ(a.Y*b.Z-a.Z*b.Y,a.Z*b.X-a.X*b.Z,a.X*b.Y-a.Y*b.X);
        }
        static V SurfaceVector(ForceField f,int k) {
            return XYZ(f.Surface[k],f.Surface[k+1],f.Surface[k+2]);
        }
        // Traverse the editor's flat BVH. Sweep the complete step, including
        // its start, so fast sparks can hit either side of an open triangle.
        static float SurfaceHit(ForceField f,V pos,V step,float hit,NORMAL_ARGUMENT) {
            V end=pos+step*hit;
            int i=0;
            while(i+8<=f.SurfaceSize) {
                int next=(int)f.Surface[i+6],count=(int)f.Surface[i+7];
                if(next<=i||next>f.SurfaceSize||count<0||count>4) break;
                V lo=SurfaceVector(f,i),hi=SurfaceVector(f,i+3);
                if((pos.X<lo.X&&end.X<lo.X)||(pos.X>hi.X&&end.X>hi.X)||
                   (pos.Y<lo.Y&&end.Y<lo.Y)||(pos.Y>hi.Y&&end.Y>hi.Y)||
                   (pos.Z<lo.Z&&end.Z<lo.Z)||(pos.Z>hi.Z&&end.Z>hi.Z)) {
                    i=next;
                    continue;
                }
                i+=8;
                if(count==0) continue;
                for(int face=0;face<count&&i+9<=next;face++,i+=9) {
                    V a=SurfaceVector(f,i),u=SurfaceVector(f,i+3),v=SurfaceVector(f,i+6);
                    V h=CollisionCross(step,v),s=pos-a;
                    float det=u.Dot(h);
                    if(det>-0.00000001f&&det<0.00000001f) continue;
                    float b=s.Dot(h)/det;
                    if(b< -0.00001f||b>1.00001f) continue;
                    V q=CollisionCross(s,u);
                    float c=step.Dot(q)/det;
                    if(c< -0.00001f||b+c>1.00001f) continue;
                    float at=v.Dot(q)/det;
                    if(at<0.0f||at>=hit) continue;
                    V n=CollisionCross(u,v);
                    float scale=Root(n.Dot(n));
                    if(scale<=0.00000001f) continue;
                    normal=n*((det<0.0f?-1.0f:1.0f)/scale);
                    hit=at;
                }
                i=next;
            }
            return hit;
        }

        TRACE_SIGNATURE {
            ForceField f=l.Forces;
            V center=XYZ(f.X,f.Y,f.Z),wind=XYZ(f.WindX,f.WindY,f.WindZ);
            V basePoint=BASE(0.0f);
            if(PETAL) basePoint=basePoint+PetalSlip(0.0f,Phase,Noise,l.Size,l.Spread);
            V pos=Outside(basePoint,center,f),drift=XYZ(0.0f,0.0f,0.0f);
            int steps=24+(int)(l.Life*14.0f);
            if(steps>72) steps=72;
            float dt=l.Life/steps;
            int sample=l.Trail>0.0f?8:0;
            float invDt=1.0f/dt,drag=1.0f/(1.0f+f.Drag*dt);
            for(int s=1;s<=steps;s++) {
                float t=(float)s/steps;
                V goal=BASE(t);
                if(PETAL) goal=goal+PetalSlip(t,Phase,Noise,l.Size,l.Spread);
                V natural=(goal-basePoint)*invDt;
                basePoint=goal;
                V force=wind;
                V relative=pos-center;
                float dist2=relative.Dot(relative);
                if(dist2<f.Range*f.Range) {
                    float dist=Root(dist2);
                    float q=1.0f-dist/f.Range;
                    float strength=q*q*(3.0f-2.0f*q)/Root(dist2+0.0064f*f.Range*f.Range);
                    V tangent=XYZ(-relative.Y,relative.X,0.0f);
                    force=force+(tangent*f.Spin-relative*f.Pull)*strength;
                }
                if(f.Gust>0.0f) {
                    // A smooth divergence-free wind. Each component depends on
                    // the other axes so nearby sparks travel in coherent eddies.
                    float u=t*l.Life*2.5f+Phase*0.35f;
                    V curl=XYZ(Sin(pos.Y*0.031f+pos.Z*0.012f+u),
                        Cos(pos.X*0.024f-pos.Z*0.019f-u*1.3f),
                        Sin(pos.X*0.016f+pos.Y*0.028f+u*0.8f));
                    force=force+curl*f.Gust;
                }
                V v=(natural+drift+force*dt)*drag;
                // Legacy layers still take a single sweep. Mesh layers can
                // strike a wall, a floor and another face in the same step.
                float began=0.0f;
                for(int pass=0;pass<3;pass++) {
                    V step=v*(dt*(1.0f-began));
                    float hit=1.0f;
                    V normal=XYZ(0.0f,0.0f,1.0f);
                    if(f.Ground>0.0f&&step.Z<0.0f&&pos.Z+step.Z<f.FloorZ)
                        hit=(f.FloorZ-pos.Z)/step.Z;
                    if(pass!=0) {relative=pos-center;dist2=relative.Dot(relative);}
                    float a=step.Dot(step),b=relative.Dot(step);
                    if(f.Sphere>0.0f&&a>0.000001f&&b<0.0f) {
                        float disc=b*b-a*(dist2-f.Sphere*f.Sphere);
                        if(disc>0.0f) {
                            float entry=(-b-Root(disc))/a;
                            if(entry<0.0f) entry=0.0f;
                            if(entry<hit) {
                                hit=entry;
                                V n=relative+step*hit;
                                normal=n*(1.0f/Root(n.Dot(n)+0.0000001f));
                            }
                        }
                    }
                    float primitive=hit;
                    if(f.SurfaceSize>0) hit=SurfaceHit(f,pos,step,hit,NORMAL_VALUE);
                    if(hit<1.0f) v=Deflect(v,normal,f);
                    V contact=pos+step*hit;
                    // Separate from the plane to avoid a second hit at time zero.
                    if(hit<primitive) contact=contact+normal*0.001f;
                    float until=hit==1.0f?1.0f:began+(1.0f-began)*hit;
                    bool again=f.SurfaceSize>0&&until<1.0f&&pass<2;
                    while(sample>=0) {
                        float target=(age-length*((float)sample/8.0f))*steps;
                        if(target>s&&s<steps) break;
                        float mix=target-(s-1);
                        if(mix<began) mix=began;
                        if(again&&mix>until) break;
                        V point=mix<=until?pos+step*((mix-began)/(1.0f-began)):contact+v*(dt*(mix-until));
                        points[sample]=Outside(point,center,f);
                        if(sample==0) return;
                        sample--;
                    }
                    if(!again) {
                        pos=Outside(contact+v*(dt*(1.0f-until)),center,f);
                        break;
                    }
                    pos=Outside(contact,center,f);began=until;
                }
                drift=v-natural;

            }
        }
