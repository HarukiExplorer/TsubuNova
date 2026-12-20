    // A beam joins two positions at the same instant. Travel provides
    // endpoints and an optional parabolic bend, never a second translation.
    static V BeamCross(V a,V b) {
        return VECTOR(a.Y*b.Z-a.Z*b.Y,a.Z*b.X-a.X*b.Z,a.X*b.Y-a.Y*b.X);
    }
    static V BeamUnit(V v,V fallback) {
        float d=v.Dot(v);
        return d>0.0000001f?v*(1.0f/Root(d)):fallback;
    }
    static V BeamSide(V tangent,V right,V up) {
        return BeamUnit(up*tangent.Dot(right)-right*tangent.Dot(up),right);
    }
    static V BeamPoint(V start,V span,Travel route,float t) {
        float d=1.0f-t;
        V p=start+span*t;
        p.Z+=4.0f*route.Lift*t*d;
        return p+route.Outgoing*(3.0f*d*d*t)+route.Incoming*(3.0f*d*t*t);
    }
    static V BeamAxis(V span,Travel route,float t) {
        float d=1.0f-t;
        V tangent=span;
        tangent.Z+=4.0f*route.Lift*(1.0f-2.0f*t);
        tangent=tangent+route.Outgoing*(3.0f*d*(1.0f-3.0f*t))+route.Incoming*(3.0f*t*(2.0f-3.0f*t));
        return BeamUnit(tangent,BeamUnit(span,span));
    }
    // Project the previous radial direction onto the next tangent plane.
    // This avoids a pinched tube when the beam curves out of its initial plane.
    static V BeamRadial(V axis,V preferred) {
        float z=axis.Z;
        V basis=VECTOR(0.0f,0.0f,1.0f);
        if(z>0.9f||z< -0.9f) basis=VECTOR(0.0f,1.0f,0.0f);
        V alt=BeamUnit(BeamCross(axis,basis),preferred);
        return BeamUnit(preferred-axis*preferred.Dot(axis),alt);
    }
    // The longitudinal coordinate is continuous across all sections. A
    // physical tube carries the spirals. Only the soft core faces the lens.
    BEAM_SIGNATURE {
        V from=VECTOR(-0.5f*l.Radius,0.0f,-0.5f*l.Height);
        V to=VECTOR(0.5f*l.Radius,0.0f,0.5f*l.Height);
        Travel route=l.Route;
        if(l.Route.Active) {
            from=route.From;to=route.To;
        }
        V span=to-from;
        from.Z+=l.Offset;
        float energy=l.Glow*Fade(32.0f*clock)*Fade(9.0f*(1.0f-clock));
        if(span.Dot(span)<0.000001f||energy<=0.0f||l.Size<=0.0f) {
            int padding=RuntimeLimits.BeamQuads;
            EMPTY_SURFACE
            return;
        }
        float run=l.Trail>0.0f&&l.Trail<l.Life*0.75f?l.Trail:l.Life*0.75f;
        float reach=l.Trail<=0.0f?1.0f:Fade(clock*l.Life/run);
        float power=energy*(0.97f+0.03f*Sin(clock*Tau*11.0f));
        float size=l.Size*(0.76f+0.24f*Fade(clock*18.0f));
        float phase=0.875f*clock;
        float spread=l.Spread;
        V horizontal=VECTOR(-span.Y,span.X,0.0f);
        V east=VECTOR(1.0f,0.0f,0.0f);
        V xAxis=BeamUnit(horizontal,east);
        V p=from,dir=BeamAxis(span,route,0.0f);
        bool cubic=route.Outgoing.Dot(route.Outgoing)+route.Incoming.Dot(route.Incoming)>0.0f;
        if(cubic) xAxis=BeamRadial(dir,xAxis);
        V refAxis=xAxis;
        V yAxis=BeamCross(dir,xAxis);
        V edge=BeamSide(dir,right,up)*(size*4.0f);
        float r0=0.0f;
        for(int i=0;i<RuntimeLimits.BeamSections;i++) {
            float s0=(float)i/RuntimeLimits.BeamSections;
            float s1=(float)(i+1)/RuntimeLimits.BeamSections;
            float t0=s0*reach,t1=s1*reach;
            V q=BeamPoint(from,span,route,t1);
            V forward=BeamAxis(span,route,t1);
            V next=BeamSide(forward,right,up)*(size*4.0f);
            V nextAxis=cubic?BeamRadial(forward,xAxis):xAxis;
            V normal=BeamCross(forward,nextAxis);
            float blend=0.5f*(t0+t1);
            V tint=l.Start*(1.0f-blend)+l.End*blend;
            float style=48.0f+mode+phase;
            Vertex a=MAKE_VERTEX(p-edge,-1.0f,s0,tint,power,style);
            Vertex b=MAKE_VERTEX(p+edge,1.0f,s0,tint,power,style);
            Vertex c=MAKE_VERTEX(q+next,1.0f,s1,tint,power,style);
            Vertex d=MAKE_VERTEX(q-next,-1.0f,s1,tint,power,style);
            EMIT_SURFACE

            float taper=Root(4.0f*s1*(1.0f-s1));
            float ripple=Sin(Tau*(2.0f*t1-3.0f*clock));
            float r1=size*taper*(0.45f+spread*(mode==0?0.7f:2.1f)+0.14f*ripple);
            float helix=power*spread*(mode==0?0.4f:1.0f);
            style=52.0f+mode+phase;
            V inner=p+xAxis*r0,outer=q+nextAxis*r1;
            for(int j=0;j<RuntimeLimits.BeamSides;j++) {
                float u=(float)j/RuntimeLimits.BeamSides,v=(float)(j+1)/RuntimeLimits.BeamSides;
                float angle=v==1.0f?0.0f:Tau*v;
                float co=Cos(angle),si=Sin(angle);
                V innerNext=p+(xAxis*co+yAxis*si)*r0;
                V outerNext=q+(nextAxis*co+normal*si)*r1;
                a=MAKE_VERTEX(inner,u+t0*l.Turns,t0,tint,helix,style);
                b=MAKE_VERTEX(innerNext,v+t0*l.Turns,t0,tint,helix,style);
                c=MAKE_VERTEX(outerNext,v+t1*l.Turns,t1,tint,helix,style);
                d=MAKE_VERTEX(outer,u+t1*l.Turns,t1,tint,helix,style);
                EMIT_SURFACE
                inner=innerNext;outer=outerNext;
            }
            p=q;dir=forward;edge=next;xAxis=nextAxis;yAxis=normal;r0=r1;
        }

        // Both ends remain readable when the shaft foreshortens to a point.
        for(int i=0;i<2+RuntimeLimits.BeamRings;i++) {
            bool ring=i>=2;
            float t=ring?(float)(i-2)/RuntimeLimits.BeamRings+clock*2.0f:(float)i;
            if(ring) t=t-(int)t;
            float at=t*reach;
            V center=BeamPoint(from,span,route,at);
            float radius=size*(ring?(1.8f+spread*3.4f)*(0.7f+t*0.47f):i==0?6.2f:8.0f);
            V tangent=BeamAxis(span,route,at);
            V radial=cubic?BeamRadial(tangent,refAxis):refAxis;
            V x=(ring?radial:right)*radius;
            V y=(ring?BeamCross(tangent,radial):up)*radius;
            V tint=l.Start*(1.0f-at)+l.End*at;
            float e=ring?power*spread*Fade(t*6.0f)*Fade((1.0f-t)*4.0f)*(mode==0?0.14f:mode==3?1.25f:0.58f):power*(i==0?0.74f:1.0f);
            float style=(ring?57.0f:56.0f)+phase;
            Vertex a=MAKE_VERTEX(center-x-y,-1.0f,-1.0f,tint,e,style);
            Vertex b=MAKE_VERTEX(center+x-y,1.0f,-1.0f,tint,e,style);
            Vertex c=MAKE_VERTEX(center+x+y,1.0f,1.0f,tint,e,style);
            Vertex d=MAKE_VERTEX(center-x+y,-1.0f,1.0f,tint,e,style);
            EMIT_SURFACE
        }

        // Deterministic impact spray, sampled analytically for scrubbing.
        for(int i=0;i<RuntimeLimits.BeamSparks;i++) {
            float age=clock*(3.0f+(i%5)*0.37f)+seed+0.618034f*i;
            age=age-(int)age;
            float theta=i*2.399963f+seed*Tau+clock*1.7f;
            V radial=xAxis*Cos(theta)+yAxis*Sin(theta);
            float speed=size*spread*(4.5f+1.4f*(i%7));
            V velocity=(radial-dir*(0.3f+0.24f*(i%6)))*speed;
            V end=p+velocity*(age*(1.0f-0.36f*age));
            V tail=end-velocity*(0.12f*Fade(age*9.0f));
            V width=BeamSide(velocity,right,up)*(size*0.24f);
            float e=power*spread*Fade(age*14.0f)*Fade(1.0f-age)*Fade((reach-0.93f)*15.0f);
            Vertex a=MAKE_VERTEX(end-width,-1.0f,0.0f,l.End,e,58.0f);
            Vertex b=MAKE_VERTEX(end+width,1.0f,0.0f,l.End,e,58.0f);
            Vertex c=MAKE_VERTEX(tail+width,1.0f,1.0f,l.End,e,58.0f);
            Vertex d=MAKE_VERTEX(tail-width,-1.0f,1.0f,l.End,e,58.0f);
            EMIT_SURFACE
        }
    }
