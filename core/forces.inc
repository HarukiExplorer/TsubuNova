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
                V origin=pos,force=wind;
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
                V step=v*dt;
                float hit=1.0f;
                V normal=XYZ(0.0f,0.0f,1.0f);
                if(f.Ground>0.0f&&step.Z<0.0f&&pos.Z+step.Z<f.FloorZ)
                    hit=(f.FloorZ-pos.Z)/step.Z;
                // Sweep along the segment to catch small spheres at high speed.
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
                if(hit<1.0f) v=Deflect(v,normal,f);
                V contact=origin+step*hit;
                pos=Outside(contact+v*(dt*(1.0f-hit)),center,f);
                drift=v-natural;
                while(sample>=0) {
                    float target=(age-length*((float)sample/8.0f))*steps;
                    if(target>s&&s<steps) break;
                    float mix=target-(s-1);
                    if(mix<0.0f) mix=0.0f;
                    V point=mix<=hit?origin+step*mix:contact+v*(dt*(mix-hit));
                    points[sample]=Outside(point,center,f);
                    if(sample==0) return;
                    sample--;
                }
            }
        }
