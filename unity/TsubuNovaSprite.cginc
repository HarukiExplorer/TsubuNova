// Shared sprite response for the Built-in, Universal and HD passes.
float4 fxSprite(float2 uv, float2 info, float3 tint) {
    float2 q=abs(uv);
    float style=fmod(info.y,4.0);
    bool streak=info.y>3.5;
    float r=streak?q.x:length(q);
    float e=exp2(-9.*r*r);
    if(style>2.5) e=1.-smoothstep(.55,.95,1.6*q.x+q.y);
    else if(style>1.5) e=exp2(-5.*r*r)*(1.-smoothstep(.65,1.,r));
    else if(style>.5) e=exp2(-42.*r*r)+.6*exp2(-62.*min(q.x,q.y))*(1.-smoothstep(0.,1.,length(q)));
    else {
        float width=min(1.,length(float2(ddx(uv.x),ddy(uv.x))));
        float inv=rsqrt(1.+2.56*width*width);
        float rr=r*r*inv*inv;
        e=(exp2(-9.*rr)+.7*exp2(-55.*rr))*(streak?inv:inv*inv);
    }
    if(streak) e*=(1.-q.y)*smoothstep(0.,.055,q.y);
    return float4(tint*e*info.x,0.);
}
