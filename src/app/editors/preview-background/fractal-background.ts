/**
 * Vertex shader: draws one quad that covers the whole canvas.
 */
const vertexShader = `#version 300 es
in vec2 a_pos;
out vec2 v_uv;
void main() {
    v_uv = vec2(a_pos.x * 0.5 + 0.5, 0.5 - a_pos.y * 0.5); // origin top-left, like CSS
    gl_Position = vec4(a_pos, 0.0, 1.0);
}`;

/**
 * Fragment shader: a fast Julia set seen through a spinning kaleidoscope, with neon colors that
 * cycle constantly and pulse on a beat of about 1.8 times per second.
 */
const fragmentShader = `#version 300 es
precision highp float;
in vec2 v_uv;
out vec4 outColor;
uniform vec2 u_res;
uniform float u_time;
uniform vec2 u_mouse; // pointer offset from the center, about -0.5 .. 0.5

void main() {
    float tau = 6.28318;

    // Sharp attack, soft decay. About 1.8 beats per second, which stays below 3 flashes per second.
    float beat = pow(0.5 + 0.5 * sin(u_time * tau * 1.8), 4.0);

    vec2 p = (v_uv - 0.5) * vec2(u_res.x / u_res.y, 1.0);

    // Kaleidoscope: fold the plane into 8 mirrored wedges that spin.
    float segment = tau / 8.0;
    float angle = atan(p.y, p.x) + u_time * 0.25;
    angle = abs(mod(angle, segment) - segment * 0.5);
    p = length(p) * vec2(cos(angle), sin(angle));

    // Zoom swings in and out, and kicks inward on every beat.
    float zoom = 2.4 + 1.1 * sin(u_time * 0.45) - 0.5 * beat;
    vec2 z = p * zoom;

    // The Julia constant orbits quickly, and the pointer pushes it hard.
    vec2 c = vec2(-0.8, 0.156)
           + 0.10 * vec2(cos(u_time * 0.9), sin(u_time * 1.3))
           + u_mouse * 0.5
           + 0.01 * beat;

    float n = 0.0;
    float m2 = 0.0;
    for (int i = 0; i < 100; i++) {
        z = vec2(z.x * z.x - z.y * z.y, 2.0 * z.x * z.y) + c;
        m2 = dot(z, z);
        if (m2 > 256.0) { break; }
        n += 1.0;
    }

    vec3 col;
    vec3 hueOffsets = vec3(0.0, 0.33, 0.67);
    if (m2 <= 256.0) {
        // Inside the set: a dark glow that flares on the beat.
        col = (0.5 + 0.5 * cos(tau * (u_time * 0.4 + hueOffsets))) * (0.15 + 0.35 * beat);
    } else {
        float sn = n - log2(log2(m2)) + 4.0; // smooth iteration count
        float t = sn * 0.06 - u_time * 0.6;  // colors flow outward
        col = 0.5 + 0.5 * cos(tau * (t + hueOffsets + u_time * 0.12));
        col = pow(col, vec3(0.7)); // push toward neon
        col *= 0.55 + 0.45 * smoothstep(0.0, 30.0, sn);
        col *= 0.8 + 0.5 * beat;
    }

    col *= 0.93 + 0.07 * sin(v_uv.y * u_res.y * 3.14159 + u_time * 4.0); // crawling scanlines
    outColor = vec4(col, 1.0);
}`;










/**
 * Draws an animated Julia-set fractal onto a canvas with WebGL.
 */
export class FractalBackground {

    private webGl: WebGL2RenderingContext;
    private shaderProgram: WebGLProgram;
    private uniformLocations: Record<string, WebGLUniformLocation | null> = {};
    private resizeObserver: ResizeObserver;
    private animationFrameId = 0;
    private startTimeMilliseconds = 0;
    private isRunning = false;
    private isDestroyed = false;
    private canvasWidth = 1;
    private canvasHeight = 1;

    private pointerPosition: { x: number; y: number } | null = null;
    private easedMouseX = 0;
    private easedMouseY = 0;
    private lastRenderSeconds = 0;

    /**
     * Sets up WebGL on the canvas, builds the shader program and the full-canvas quad, and
     * starts watching the canvas for size changes. Throws if WebGL2 isn't available.
     *
     * @param canvas The canvas element to render onto.
     * @param shouldAnimate True to animate the fractal, false to draw a single still frame.
     * @param onReady Called once after setup, so the caller can show the canvas.
     */
    constructor(
        private canvas: HTMLCanvasElement,
        private shouldAnimate: boolean,
        onReady: () => void,
    ) {
        const webGl = canvas.getContext( 'webgl2', { alpha: false, antialias: false } );
        if ( !webGl ) {
            throw new Error( 'WebGL2 not available' );
        }
        this.webGl = webGl;

        this.shaderProgram = this.linkProgram( vertexShader, fragmentShader );
        webGl.useProgram( this.shaderProgram );
        for ( const uniformName of [ 'u_res', 'u_time', 'u_mouse' ] ) {
            this.uniformLocations[ uniformName ] = webGl.getUniformLocation( this.shaderProgram, uniformName );
        }

        // One quad that covers the whole canvas.
        const vertexBuffer = webGl.createBuffer();
        webGl.bindBuffer( webGl.ARRAY_BUFFER, vertexBuffer );
        webGl.bufferData( webGl.ARRAY_BUFFER, new Float32Array( [ -1, -1, 1, -1, -1, 1, 1, 1 ] ), webGl.STATIC_DRAW );
        const positionAttribute = webGl.getAttribLocation( this.shaderProgram, 'a_pos' );
        webGl.enableVertexAttribArray( positionAttribute );
        webGl.vertexAttribPointer( positionAttribute, 2, webGl.FLOAT, false, 0, 0 );

        this.resizeObserver = new ResizeObserver( () => this.resize() );
        this.resizeObserver.observe( canvas );
        this.resize();

        // There are no textures to wait for. The callback runs later so the caller's
        // variable exists.
        Promise.resolve().then( () => {
            if ( !this.isDestroyed ) {
                onReady();
            }
        } );
    }










    /**
     * Sets where the pointer is, which steers the shape of the fractal.
     *
     * @param position Pointer position in CSS pixels relative to the canvas, or null when away.
     */
    public setPointer( position: { x: number; y: number } | null ): void {
        this.pointerPosition = position;
    }










    /**
     * Starts drawing. Draws a single frame when animation is turned off.
     */
    public start(): void {
        this.isRunning = true;
        if ( this.animationFrameId ) {
            return;
        }

        if ( !this.shouldAnimate ) {
            this.render( 0 );
            return;
        }

        this.startTimeMilliseconds = performance.now();
        this.lastRenderSeconds = 0;
        
        /**
         * Draws the next frame and schedules the one after it.
         *
         * @param nowMilliseconds The browser's timestamp for this frame, in milliseconds.
         */
        const drawFrame = ( nowMilliseconds: number ): void => {
            this.animationFrameId = requestAnimationFrame( drawFrame );
            this.render( ( nowMilliseconds - this.startTimeMilliseconds ) / 1000 );
        };
        this.animationFrameId = requestAnimationFrame( drawFrame );
    }










    /**
     * Stops drawing.
     */
    public stop(): void {
        this.isRunning = false;
        cancelAnimationFrame( this.animationFrameId );
        this.animationFrameId = 0;
    }










    /**
     * Stops drawing and frees the shader and the WebGL context.
     */
    public destroy(): void {
        this.isDestroyed = true;
        this.stop();
        this.resizeObserver.disconnect();
        this.webGl.deleteProgram( this.shaderProgram );
        this.webGl.getExtension( 'WEBGL_lose_context' )?.loseContext();
    }










    /**
     * Draws one frame.
     *
     * @param seconds Seconds since the animation started.
     */
    private render( seconds: number ): void {
        const webGl = this.webGl;

        const isFollowingPointer = this.shouldAnimate && this.pointerPosition !== null;
        const targetX = isFollowingPointer ? this.pointerPosition!.x / this.canvasWidth - 0.5 : 0;
        const targetY = isFollowingPointer ? this.pointerPosition!.y / this.canvasHeight - 0.5 : 0;
        const elapsedSeconds = Math.min( 0.1, Math.max( 0, seconds - this.lastRenderSeconds ) );
        const easing = 1 - Math.exp( -elapsedSeconds * 4 );
        this.easedMouseX += ( targetX - this.easedMouseX ) * easing;
        this.easedMouseY += ( targetY - this.easedMouseY ) * easing;
        this.lastRenderSeconds = seconds;

        webGl.uniform2f( this.uniformLocations[ 'u_res' ], this.canvasWidth, this.canvasHeight );
        webGl.uniform1f( this.uniformLocations[ 'u_time' ], seconds );
        webGl.uniform2f( this.uniformLocations[ 'u_mouse' ], this.easedMouseX, this.easedMouseY );
        webGl.drawArrays( webGl.TRIANGLE_STRIP, 0, 4 );
    }










    /**
     * Matches the canvas resolution to its on-screen size.
     */
    private resize(): void {
        if ( this.isDestroyed ) {
            return;
        }

        // Fractals are smooth, so there is no need to render at HiDPI.
        const pixelRatio = Math.min( window.devicePixelRatio || 1, 1 );
        this.canvasWidth = Math.max( 1, this.canvas.clientWidth );
        this.canvasHeight = Math.max( 1, this.canvas.clientHeight );
        this.canvas.width = Math.round( this.canvasWidth * pixelRatio );
        this.canvas.height = Math.round( this.canvasHeight * pixelRatio );
        this.webGl.viewport( 0, 0, this.canvas.width, this.canvas.height );

        if ( !this.shouldAnimate && this.isRunning ) {
            this.render( 0 );
        }
    }










    /**
     * Compiles both shaders and links them into one program.
     *
     * @param vertexSource The vertex shader source.
     * @param fragmentSource The fragment shader source.
     * @returns The linked program.
     */
    private linkProgram( vertexSource: string, fragmentSource: string ): WebGLProgram {
        const webGl = this.webGl;
        const program = webGl.createProgram()!;
        webGl.attachShader( program, this.compileShader( webGl.VERTEX_SHADER, vertexSource ) );
        webGl.attachShader( program, this.compileShader( webGl.FRAGMENT_SHADER, fragmentSource ) );
        webGl.linkProgram( program );

        if ( !webGl.getProgramParameter( program, webGl.LINK_STATUS ) ) {
            throw new Error( webGl.getProgramInfoLog( program ) || 'link error' );
        }

        return program;
    }










    /**
     * Compiles one shader.
     *
     * @param type Either the vertex or the fragment shader type.
     * @param source The shader source.
     * @returns The compiled shader.
     */
    private compileShader( type: number, source: string ): WebGLShader {
        const webGl = this.webGl;
        const shader = webGl.createShader( type )!;
        webGl.shaderSource( shader, source );
        webGl.compileShader( shader );

        if ( !webGl.getShaderParameter( shader, webGl.COMPILE_STATUS ) ) {
            throw new Error( webGl.getShaderInfoLog( shader ) || 'shader error' );
        }

        return shader;
    }

}
