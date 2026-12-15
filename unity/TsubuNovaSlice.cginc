// Interpolate adjacent Z planes of a linear 2D atlas, then composite the
// resulting optical slab with the same premultiplied blend as the particles.
float4 fxSlice(float3 q,float3 settings,float seconds,sampler2D tex) {
    if(any(q<0.)||any(q>1.)) return float4(0.,0.,0.,0.);
    float n=settings.x>.5?64.:32.;
    float3 f=q*27.+float3(.13,-.73,-2.25)*seconds;
    float m=fxNoise(f.x+.71*f.z,f.y+.52*f.z)-.5;
    float b=fxNoise(2.39*(f.y+.43*f.x)+m,2.39*(f.z-.75*f.x)+m)-.5;
    float c=fxNoise(5.73*(f.z+.55*f.y)+b,5.73*(f.x-.57*f.y)+b)-.5;
    float r=(1.26*m+1.12*b+.64*c)*settings.z*2.;
    q+=float3(m+b,b-c,c+m)*settings.z*.029;
    q=clamp(q,.5/n,1.-.5/n);
    float z=q.z*n-.5;
    float2 a=float2(q.x,(q.y+floor(z))/n);
    float2 d=float2(q.x,(q.y+min(n-1.,floor(z)+1.))/n);
    float4 lo=tex2Dlod(tex,float4(a,0.,0.));
    float4 hi=tex2Dlod(tex,float4(d,0.,0.));
    float4 g=lerp(lo,hi,frac(z));
    float density=clamp(.85+1.38*r,0.,2.3);
    float alpha=1.-pow(max(.00001,1.-g.a*g.a),2.*settings.y*density);
    float heat=smoothstep(.24,.66,g.r);
    float3 rgb=4.*g.rgb*g.rgb*clamp(1.+r*(.82+heat*.45),.1,2.35);
    rgb.gb*=max(.1,1.+heat*.54*r);
    return float4(rgb*alpha,alpha);
}
