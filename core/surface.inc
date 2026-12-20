    // Two hemispheres use the same disc chart. The petals profile folds each
    // chart from its root, so a single azimuth can have several depths. There
    // is no camera input. Closing the seam at angle zero keeps the edges exact.
    SURFACE_CONSTANT int SurfaceQuads = 2*RuntimeLimits.SurfaceSectors*RuntimeLimits.SurfaceRings;

    // The low two profile bits preserve the existing shape ID. A fixed
    // grid uses fewer slots in exported clips. Auto morphs the intermediate
    // vertices into their neighbours and keeps the clip's offsets stable.
    SURFACE_HELPER int SectorsFor(int grid) {
        return grid==RuntimeLimits.GridCompact?RuntimeLimits.SurfaceSectors/2:
               grid==RuntimeLimits.GridLow?RuntimeLimits.LowSectors:
               grid==RuntimeLimits.GridMedium?RuntimeLimits.MediumSectors:RuntimeLimits.SurfaceSectors;
    }
    SURFACE_HELPER int RingsFor(int grid) {
        return grid==RuntimeLimits.GridCompact?RuntimeLimits.SurfaceRings/2:
               grid==RuntimeLimits.GridLow?RuntimeLimits.LowRings:
               grid==RuntimeLimits.GridMedium?RuntimeLimits.MediumRings:RuntimeLimits.SurfaceRings;
    }
    SURFACE_HELPER int QuadsForSurface(int profile) {
        int grid=profile/RuntimeLimits.ProfileStride;
        return 2*SectorsFor(grid)*RingsFor(grid);
    }

    // Vertex colours carry the premultiplied drawing so one small RGB grid
    // works in every player without extra samplers, file IO or image codecs.
    SURFACE_CONSTANT int TextureQuads = RuntimeLimits.TextureSteps*RuntimeLimits.TextureSteps;

    // Use one grid period in repeating mode. Mirroring takes a round trip.
    // Pixel coordinates stay bounded by the public tile and speed limits.
    static float FlowPosition(float x,bool mirror) {
        int last=RuntimeLimits.TextureSteps;
        int period=mirror?2*last:last+1;
        if(!(x>-4096.0f&&x<4096.0f)) return 0.0f;
        x-=period*(int)(x/period);
        if(x<0.0f) x+=period;
        if(x>=period) return 0.0f;
        return mirror&&x>last?period-x:x;
    }
    static V GridPixel(PIXEL_BUFFER pixels,int row,int column) {
        int p=(row*(RuntimeLimits.TextureSteps+1)+column)*3;
        return VECTOR((float)pixels[p],(float)pixels[p+1],(float)pixels[p+2]);
    }
    static V FlowPixel(PIXEL_BUFFER pixels,TextureFlow flow,int row,int column,float phase) {
        if(flow.Tiles==0) return GridPixel(pixels,row,column);
        int width=RuntimeLimits.TextureSteps;
        float distance=(flow.Mirror?width*2:width+1)*phase/Tau;
        float x=(float)column*flow.Tiles-flow.SpeedU*distance;
        float y=(float)row*flow.Tiles+flow.SpeedV*distance;
        if(flow.Ripple>0.0f) {
            float displacement=0.0625f*width*flow.Ripple*(1.0f-Cos(phase));
            x+=displacement*Sin(2.0f*Tau*row/width+phase);
            y+=displacement*Cos(Tau*column/width+phase);
        }
        x=FlowPosition(x,flow.Mirror);
        y=FlowPosition(y,flow.Mirror);
        int x0=(int)x,y0=(int)y;
        int x1=x0==width?0:x0+1,y1=y0==width?0:y0+1;
        float u=x-x0,v=y-y0;
        V a=GridPixel(pixels,y0,x0)*(1.0f-u)+GridPixel(pixels,y0,x1)*u;
        V b=GridPixel(pixels,y1,x0)*(1.0f-u)+GridPixel(pixels,y1,x1)*u;
        return a*(1.0f-v)+b*v;
    }

    static Vertex TexturePoint(V center,V axisX,V axisY,V axisZ,V tint,
            float energy,float style,int profile,float depth,float phase,
            PIXEL_BUFFER pixels,TextureFlow flow,float side,int column,int row) {
        float u=2.0f*column/RuntimeLimits.TextureSteps-1.0f,v=1.0f-2.0f*row/RuntimeLimits.TextureSteps;
        V sampleColor=FlowPixel(pixels,flow,row,column,phase);
        V rgb=VECTOR(tint.X*sampleColor.X,tint.Y*sampleColor.Y,tint.Z*sampleColor.Z);
        float x=u,y=v,h=0.0f;
        if(profile!=ProfileId.Plane) {
            // Map the square to two hemispheres with a shared equator.
            x*=Root(1.0f-0.5f*v*v);
            y*=Root(1.0f-0.5f*u*u);
            h=depth*side*Root((1.0f-u*u)*(1.0f-v*v));
            if(profile==ProfileId.Petals) h*=0.65f+0.35f*Cos(7.0f*x+phase)*Sin(6.0f*y+phase);
        }
        V position=center+axisX*x+axisY*y+axisZ*h;
        return MAKE_VERTEX(position,u,v,rgb,energy,style);
    }
    TEXTURE_SIGNATURE {
        V hor=axisX*Cos(spin)+axisY*Sin(spin),ver=axisY*Cos(spin)-axisX*Sin(spin);
        tint=tint*(1.0f/255.0f);
        if(profile!=ProfileId.Plane) energy*=0.5f;
        for(int side=profile==ProfileId.Plane?1:-1;side<=1;side+=2) {
            for(int row=0;row<RuntimeLimits.TextureSteps;row++) {
                Vertex a=TexturePoint(center,hor,ver,axisZ,tint,energy,style,profile,depth,phase,pixels,flow,side,0,row+1);
                Vertex d=TexturePoint(center,hor,ver,axisZ,tint,energy,style,profile,depth,phase,pixels,flow,side,0,row);
                for(int column=1;column<=RuntimeLimits.TextureSteps;column++) {
                    Vertex b=TexturePoint(center,hor,ver,axisZ,tint,energy,style,profile,depth,phase,pixels,flow,side,column,row+1);
                    Vertex c=TexturePoint(center,hor,ver,axisZ,tint,energy,style,profile,depth,phase,pixels,flow,side,column,row);
                    EMIT_SURFACE
                    a=b;d=c;
                }
            }
        }
    }

    static Vertex SurfacePoint(V center,V axisX,V axisY,V axisZ,V tint,
            float energy,float style,int profile,float depth,float phase,float spin,
            float side,int sector,int ring,bool shader,int sectors,int rings,float morph,V eye,bool facing) {
        float uGrid=sector-(sector%2)*morph;
        float vGrid=ring-(ring%2)*morph;
        float a=sector==sectors?0.0f:Tau*uGrid/sectors;
        float f=vGrid/rings;
        float h,r,uv,angle=a+spin;
        float radial=0.0f,tangent=0.0f,axial=0.0f;
        if(profile==ProfileId.Petals) {
            float wave=Cos(3.0f*(a+0.50f*f)+phase+0.18f*Sin(6.0f*f+phase)+side*0.58f);
            float tilt=depth*(0.55f+0.62f*wave+0.06f*f)*(0.23f+0.77f*Fade(f*3.4f));
            uv=f;
            h=side*f*Sin(tilt);
            r=f*Cos(tilt);
            angle+=side*(0.04f+0.22f*f);
            if(facing) {
                // Analytic tangents of the folded sheet in the radial,
                // angular and axial basis. Divide the angle derivative by
                // f before crossing so it stays defined at the center.
                float bend=6.0f*f+phase;
                float dw=-Sin(3.0f*(a+0.50f*f)+phase+0.18f*Sin(bend)+side*0.58f);
                float ramp=0.23f+0.77f*Fade(f*3.4f);
                float k=f*3.4f;
                float slope=k>=1.0f?0.0f:0.77f*3.4f*6.0f*k*(1.0f-k);
                float phiA=side*depth*1.86f*dw*ramp;
                float phiF=side*depth*((0.62f*dw*(1.5f+1.08f*Cos(bend))+0.06f)*ramp
                             +(0.55f+0.62f*wave+0.06f*f)*slope);
                float twist=f*(phiF-side*0.22f*phiA);
                float c=Cos(tilt),s=side*Sin(tilt);
                radial=-c*(s+twist*c);
                tangent=-phiA;
                axial=c*(c-twist*s);
            }
        } else {
            float latitude=Tau*0.25f*f;
            uv=r=ring==rings?1.0f:Sin(latitude);
            h=ring==rings?0.0f:side*depth*Cos(latitude);
            if(facing) {radial=r*depth;axial=ring==rings?0.0f:side*Cos(latitude);}
        }
        // A pressure wave rolls out in three dimensions. Displace both
        // halves together to keep a continuous equator at the shock front.
        if(!shader&&profile==ProfileId.Shell)
            h+=depth*r*r*(0.23f*Sin(3.0f*a+phase)+0.12f*Cos(5.0f*a-phase));
        V position=center+axisX*(r*Cos(angle))+axisY*(r*Sin(angle))+axisZ*h;
        // Red carries signed depth in [0,1] on the same channel as a rock's
        // local Z. Blue carries the animated tint blend. Wave uses normal RGB.
        if(shader) tint.X=0.5f+0.25f*h;
        if(facing) {
            // Keep the signed dot until after raster interpolation. Taking
            // the absolute value here would split the rim at the silhouette.
            float ca=Cos(angle),sa=Sin(angle);
            V normal=axisX*(ca*radial-sa*tangent)+axisY*(sa*radial+ca*tangent)+axisZ*axial;
            float nn=normal.Dot(normal);
            tint.Y=nn>0.00000001f?0.5f+0.5f*normal.Dot(eye)/Root(nn):1.0f;
        }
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
        int grid=profile/RuntimeLimits.ProfileStride;
        int sectors=SectorsFor(grid),rings=RingsFor(grid);
        int allocated=2*sectors*rings;
        profile%=RuntimeLimits.ProfileStride;
        float morph=grid==RuntimeLimits.GridAuto?Fade(lod):0.0f;
        if(morph>=1.0f) {
            sectors/=2;rings/=2;morph=0.0f;
        }
        if(!shader&&style>=14.0f) {
            V originalX=axisX;
            axisX=originalX*0.946f+axisY*0.324f;
            axisY=(axisY*0.946f-originalX*0.324f)*0.73f;
        }
        for(int side=-1;side<=1;side+=2) {
            for(int sector=0;sector<sectors;sector++) {
                Vertex a=SurfacePoint(center,axisX,axisY,axisZ,tint,energy,style,profile,depth,phase,spin,side,sector,0,shader,sectors,rings,morph,eye,facing);
                Vertex b=a;
                for(int ring=1;ring<=rings;ring++) {
                    Vertex d=SurfacePoint(center,axisX,axisY,axisZ,tint,energy,style,profile,depth,phase,spin,side,sector,ring,shader,sectors,rings,morph,eye,facing);
                    Vertex c=SurfacePoint(center,axisX,axisY,axisZ,tint,energy,style,profile,depth,phase,spin,side,sector+1,ring,shader,sectors,rings,morph,eye,facing);
                    EMIT_SURFACE
                    a=d;b=c;
                }
            }
        }
        int padding=allocated-2*sectors*rings;
        if(padding>0) {EMPTY_SURFACE}
    }

    // Four tapered faces and four cut tips use the same eight-quad
    // allocation as a trail. The mesh is independent of the camera.
    CRYSTAL_SIGNATURE {
        V across=VECTOR(-axis.Y,axis.X,0.0f);
        float length=Root(rise.Dot(rise)+0.000001f);
        float tilt=rise.Dot(axis)/length;
        V along=VECTOR(axis.X*rise.Z/length,axis.Y*rise.Z/length,-tilt);
        float twist=Tau*phase;
        float shoulder=0.52f+0.16f*Sin(11.0f*phase);
        V tip=basePoint+rise*2.0f;
        V neck=basePoint+rise*(1.0f+shoulder);
        V source=VECTOR(-0.46f,0.41f,0.79f);
        for(int i=0;i<4;++i) {
            float a=twist+Tau*0.25f*i;
            V p=across*Cos(a)+along*Sin(a);
            V q=along*Cos(a)-across*Sin(a);
            V normal=(p+q)*0.70710678f;
            float incidence=normal.Dot(source);
            float viewX=normal.Dot(right),viewY=normal.Dot(up);
            float grazing=Fade(2.3f*(viewX*viewX+viewY*viewY-0.55f));
            float light=energy*(0.48f+0.31f*incidence+0.28f*grazing);
            V bottomA=basePoint+p*(0.58f*width),bottomB=basePoint+q*(0.58f*width);
            V topA=neck+p*width,topB=neck+q*width;
            Vertex v0=MAKE_VERTEX(bottomA,-1.0f,-1.0f,tint,light,15.25f);
            Vertex v1=MAKE_VERTEX(bottomB,1.0f,-1.0f,tint,light,15.25f);
            Vertex v2=MAKE_VERTEX(topB,1.0f,shoulder,tint,light,15.25f);
            Vertex v3=MAKE_VERTEX(topA,-1.0f,shoulder,tint,light,15.25f);
            EMIT_CRYSTAL
            float flash=energy*(0.87f-0.33f*incidence+0.26f*grazing);
            v0=MAKE_VERTEX(topA,-1.0f,shoulder,tint,flash,15.25f);
            v1=MAKE_VERTEX(topB,1.0f,shoulder,tint,flash,15.25f);
            v2=MAKE_VERTEX(tip,0.0f,1.0f,tint,flash,15.25f);
            v3=v2;
            EMIT_CRYSTAL
        }
    }

    // Keep the particle centres in emitter space as the camera moves.
    // Age samples the same path for a sprite and every section of its tail.
    static V GatherPoint(float age,float life,float radius,float height,float offset,float spread,
                         float turns,float gravity,float direction,float radial,float noise,float phase) {
        float inward=1.0f-age*age;
        float range=(0.64f+0.36f*radial)*inward;
        float spin=turns*age*(0.29f+0.71f*age);
        float wobble=0.17f*spread*Sin(Tau*(phase+age));
        float angle=Tau*(direction+spin)+wobble;
        float latitude=noise*spread;
        float distance=radius*range*Root(1.0f-latitude*latitude);
        float z=height*range*(latitude+0.24f*Sin(2.0f*angle+phase*Tau));
        z+=0.5f*gravity*life*life*age*(1.0f-age);
        return VECTOR(Cos(angle)*distance,Sin(angle)*distance,z+offset);
    }

    // Use a common trunk, then separate toward persistent 3D fork endpoints.
    // All movement is continuous in time, even during a bright return stroke.
    static V BoltPoint(float t,float clock,float radius,float height,float offset,float spread,
                       float phase,float heading,float reach,float noise) {
        float drift=0.49f*Sin(5.6f*clock)+0.11f*Sin(14.7f*clock);
        float bend=t*(1.0f-t);
        float fork=Fade((t-0.09f-0.32f*phase)*1.95f);
        float arc=Tau*heading+0.12f*Sin(7.1f*clock+phase*Tau);
        float branch=spread*(0.22f+0.68f*reach)*fork;
        float jag=fork*(0.025f+0.093f*spread)*Sin(41.0f*t+17.0f*phase+drift);
        float x=bend*(0.64f*Sin(10.7f*t+drift)+0.27f*Sin(29.6f*t-drift));
        float y=bend*(0.54f*Cos(12.5f*t-drift)+0.25f*Sin(23.8f*t+drift));
        float z=offset+height*t*(1.0f-0.43f*spread*fork*(noise+1.0f));
        return VECTOR(radius*(x+branch*Cos(arc)+jag),radius*(y+branch*Sin(arc)-0.58f*jag),z);
    }
    static float BoltLight(float clock,float phase) {
        float flare=0.5f+0.5f*Cos(27.0f*clock+0.9f*phase+0.6f*Sin(13.0f*clock));
        float residual=0.31f+0.13f*Sin(12.0f*clock+Tau*phase);
        return Fade(clock*45.0f)*Fade((1.0f-clock)*2.6f)*(residual+0.67f*flare*flare);
    }

    // A petal slips sideways as it rolls. Its two local axes are perpendicular
    // even when viewed edge on, independently of the observer's camera.
    static V PetalSlip(float age,float phase,float noise,float size,float spread) {
        float sway=Tau*(age*(1.7f+0.42f*noise)+phase);
        float a=Tau*phase+0.37f*Sin(0.72f*sway);
        float slip=size*spread*(2.45f*Sin(sway)+0.63f*Sin(2.1f*sway));
        return VECTOR(slip*Cos(a),slip*Sin(a),size*spread*0.48f*Cos(2.0f*sway));
    }
    static V PetalAxis(float age,float phase,float noise,float heading,float width,bool across) {
        float flutter=Tau*(phase+age*(1.55f+0.52f*noise));
        float yaw=Tau*heading+1.76f*age*noise+0.54f*Sin(flutter);
        float tilt=0.71f+0.87f*Sin(flutter+0.53f)+0.28f*Sin(2.63f*flutter);
        if(across) return VECTOR(-Sin(yaw)*width,Cos(yaw)*width,0.0f);
        return VECTOR(Cos(yaw)*Cos(tilt)*width,Sin(yaw)*Cos(tilt)*width,Sin(tilt)*width);
    }

    // Stable particle indices keep phases and force trajectories identical across
    // distances. Fade one sixth of the transition at a time, retiring the tail
    // first. Small accents, authored meshes, surfaces and gas are preserved.
    static float ParticleWeight(int path,int count,int index,float lod) {
        if(!(lod>0.0f)||count<=12||!(path<=MotionId.Infall||path==MotionId.Nova||path==MotionId.Gather||path==MotionId.Arc||path==MotionId.Surge)) return 1.0f;
        int floorCount=(count+3)/4;
        if(floorCount<12) floorCount=12;
        if(index<floorCount) return 1.0f;
        float rank=((float)(index-floorCount)+0.5f)/(count-floorCount);
        return Fade(6.0f*(1.0f-lod)-5.0f*rank);
    }
