    // Two hemispheres use the same disc chart. The petals profile folds each
    // chart from its root, so a single azimuth can have several depths. There
    // is no camera input. Closing the seam at angle zero keeps the edges exact.
    SURFACE_CONSTANT int SurfaceSectors = 96;
    SURFACE_CONSTANT int SurfaceRings = 12;
    SURFACE_CONSTANT int SurfaceQuads = 2*SurfaceSectors*SurfaceRings;

    static Vertex SurfacePoint(V center,V axisX,V axisY,V axisZ,V tint,
            float energy,float style,int profile,float depth,float phase,float spin,
            float side,int sector,int ring,bool shader) {
        float a=sector==SurfaceSectors?0.0f:Tau*sector/SurfaceSectors;
        float f=(float)ring/SurfaceRings;
        float h,r,uv,angle=a+spin;
        if(profile==1) {
            float wave=Cos(3.0f*(a+0.50f*f)+phase+0.18f*Sin(6.0f*f+phase)+side*0.58f);
            float tilt=depth*(0.55f+0.62f*wave+0.06f*f)*(0.23f+0.77f*Fade(f*3.4f));
            uv=f;
            h=side*f*Sin(tilt);
            r=f*Cos(tilt);
            angle+=side*(0.04f+0.22f*f);
        } else {
            float latitude=Tau*0.25f*f;
            uv=r=ring==SurfaceRings?1.0f:Sin(latitude);
            h=ring==SurfaceRings?0.0f:side*depth*Cos(latitude);
        }
        // A pressure wave rolls out in three dimensions. Displace both
        // halves together to keep a continuous equator at the shock front.
        if(!shader&&profile==0)
            h+=depth*r*r*(0.23f*Sin(3.0f*a+phase)+0.12f*Cos(5.0f*a-phase));
        V position=center+axisX*(r*Cos(angle))+axisY*(r*Sin(angle))+axisZ*h;
        // Red carries signed depth in [0,1] on the same channel as a rock's
        // local Z. Blue carries the animated tint blend. Wave uses normal RGB.
        if(shader) tint.X=0.5f+0.25f*h;
        float u=uv*Cos(a),v=uv*Sin(a);
        if(!shader&&style>=14.0f) {
            // The legacy veil shader reads a skewed ellipse. Undo that
            // projection in its chart so the *mesh* sets its silhouette.
            float x=u,y=v/3.65f;
            u=0.946f*x-0.324f*y;
            v=0.324f*x+0.946f*y;
        }
        return MAKE_VERTEX(position,u,v,tint,energy*0.5f,style);
    }

    SURFACE_SIGNATURE {
        if(!shader&&style>=14.0f) {
            V originalX=axisX;
            axisX=originalX*0.946f+axisY*0.324f;
            axisY=(axisY*0.946f-originalX*0.324f)*0.73f;
        }
        for(int side=-1;side<=1;side+=2) {
            for(int sector=0;sector<SurfaceSectors;sector++) {
                Vertex a=SurfacePoint(center,axisX,axisY,axisZ,tint,energy,style,profile,depth,phase,spin,side,sector,0,shader);
                Vertex b=a;
                for(int ring=1;ring<=SurfaceRings;ring++) {
                    Vertex d=SurfacePoint(center,axisX,axisY,axisZ,tint,energy,style,profile,depth,phase,spin,side,sector,ring,shader);
                    Vertex c=SurfacePoint(center,axisX,axisY,axisZ,tint,energy,style,profile,depth,phase,spin,side,sector+1,ring,shader);
                    EMIT_SURFACE
                    a=d;b=c;
                }
            }
        }
    }
