/**
 * The three texture files that make up one physically based material.
 */
export interface PbrMaps {
    color: string;
    normal: string;
    roughness: string;
}










/**
 * Settings for one PBR background.
 */
export interface PbrOptions {
    /** Display size of one tile in CSS pixels (tiles are square). */
    tile: number;
    /** Seconds to scroll 3 tiles right and 1 tile down. */
    duration: number;
    /** False draws a single frame and never loops (reduced motion). */
    animate: boolean;
    /** True for DirectX-style normal maps, which flip the green channel. */
    flipGreen?: boolean;
    /** Overall brightness multiplier, 1 by default. */
    exposure?: number;
}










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
 * Fragment shader: scrolls the textures and lights them with one point light.
 */
const fragmentShader = `#version 300 es
precision highp float;
in vec2 v_uv;
out vec4 outColor;
uniform sampler2D u_color;
uniform sampler2D u_normal;
uniform sampler2D u_rough;
uniform vec2 u_res;       // canvas size, CSS px
uniform vec2 u_tile;      // tile size, CSS px
uniform vec2 u_scroll;    // pattern offset, CSS px
uniform vec2 u_light;     // light position, CSS px
uniform float u_lightZ;   // light height above the surface, CSS px
uniform float u_flipGreen;
uniform float u_exposure;

void main() {
    vec2 px = v_uv * u_res;
    vec2 uv = (px - u_scroll) / u_tile;

    vec3 albedo = pow(texture(u_color, uv).rgb, vec3(2.2));
    vec3 n = texture(u_normal, uv).rgb * 2.0 - 1.0;
    n.y *= u_flipGreen;
    n = normalize(n);
    float rough = texture(u_rough, uv).r;

    vec3 toLight = vec3(u_light.x - px.x, px.y - u_light.y, u_lightZ); // y up
    float dist = length(toLight.xy);
    vec3 L = normalize(toLight);
    vec3 H = normalize(L + vec3(0.0, 0.0, 1.0));

    float diff = max(dot(n, L), 0.0);
    float shininess = mix(96.0, 6.0, rough);
    float spec = pow(max(dot(n, H), 0.0), shininess) * (1.0 - rough) * 0.6;
    float atten = 1.0 / (1.0 + 2.0 * pow(dist / max(u_res.x, u_res.y), 2.0));

    vec3 lightCol = vec3(1.0, 0.95, 0.85);
    vec3 lit = (albedo * (0.25 + diff * atten * 1.1 * lightCol) + spec * atten * lightCol) * u_exposure;
    outColor = vec4(pow(clamp(lit, 0.0, 1.0), vec3(1.0 / 2.2)), 1.0);
}`;

/**
 * Draws a scrolling, lit PBR texture (color, normal and roughness maps) onto a canvas with WebGL.
 */
export class PbrBackground {

    private webGl: WebGL2RenderingContext;
    private shaderProgram: WebGLProgram;
    private uniformLocations: Record<string, WebGLUniformLocation | null> = {};
    private textures: WebGLTexture[] = [];
    private resizeObserver: ResizeObserver;
    private animationFrameId = 0;
    private startTimeMilliseconds = 0;
    private isRunning = false;
    private areTexturesReady = false;
    private isDestroyed = false;
    private canvasWidth = 1;
    private canvasHeight = 1;

    // The light eases toward the pointer, or toward its slow path when there is no pointer.
    private pointerPosition: { x: number; y: number } | null = null;
    private lightX = NaN;
    private lightY = NaN;
    private lightHeight = NaN;
    private lastRenderSeconds = 0;

    /**
     * Creates a new PBR background renderer and loads the texture maps.
     * 
     * @param canvas The canvas element to render onto.
     * @param maps The three texture files (color, normal, roughness) for the material.
     * @param options Display and animation settings for the background.
     * @param onReady Called once after setup, so the caller can show the canvas.
     */
    constructor(
        private canvas: HTMLCanvasElement,
        maps: PbrMaps,
        private options: PbrOptions,
        onReady: () => void,
    ) {
        const webGl = canvas.getContext( 'webgl2', { alpha: false, antialias: false } );
        if ( !webGl ) {
            throw new Error( 'WebGL2 not available' );
        }
        this.webGl = webGl;

        this.shaderProgram = this.linkProgram( vertexShader, fragmentShader );
        webGl.useProgram( this.shaderProgram );
        const uniformNames = [
            'u_color', 'u_normal', 'u_rough', 'u_res', 'u_tile',
            'u_scroll', 'u_light', 'u_lightZ', 'u_flipGreen', 'u_exposure',
        ];
        for ( const uniformName of uniformNames ) {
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

        const textureUrls = [ maps.color, maps.normal, maps.roughness ];
        Promise.all( textureUrls.map( url => this.loadImage( url ) ) ).then( images => {
            if ( this.isDestroyed ) {
                return;
            }

            images.forEach( ( image, unit ) => this.textures.push( this.createTexture( unit, image ) ) );
            webGl.uniform1i( this.uniformLocations[ 'u_color' ], 0 );
            webGl.uniform1i( this.uniformLocations[ 'u_normal' ], 1 );
            webGl.uniform1i( this.uniformLocations[ 'u_rough' ], 2 );
            this.areTexturesReady = true;
            this.resize();
            onReady();
            if ( this.isRunning ) {
                this.start();
            }
        } ).catch( () => {
            // Texture load failure is non-critical; CSS fallback activates automatically.
            // No log needed to avoid noise from optional visual effects.
        } );
    }










    /**
     * Sets where the light should go. Without a pointer, it follows its slow path.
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
        if ( !this.areTexturesReady || this.animationFrameId ) {
            return;
        }

        if ( !this.options.animate ) {
            this.render( 0 );
            return;
        }

        this.startTimeMilliseconds = performance.now();
        this.lastRenderSeconds = 0;
        const drawFrame = ( nowMilliseconds: number ): void => {
            this.animationFrameId = requestAnimationFrame( drawFrame );
            this.render( ( nowMilliseconds - this.startTimeMilliseconds ) / 1000 );
        };
        this.animationFrameId = requestAnimationFrame( drawFrame );
    }










    /**
     * Stops drawing but keeps the textures loaded.
     */
    public stop(): void {
        this.isRunning = false;
        cancelAnimationFrame( this.animationFrameId );
        this.animationFrameId = 0;
    }










    /**
     * Stops drawing and frees the textures, the shader and the WebGL context.
     */
    public destroy(): void {
        this.isDestroyed = true;
        this.stop();
        this.resizeObserver.disconnect();
        this.textures.forEach( texture => this.webGl.deleteTexture( texture ) );
        this.webGl.deleteProgram( this.shaderProgram );

        // Browsers only allow about 16 live contexts, so release this one right away.
        this.webGl.getExtension( 'WEBGL_lose_context' )?.loseContext();
    }










    /**
     * Draws one frame.
     *
     * @param seconds Seconds since the animation started.
     */
    private render( seconds: number ): void {
        const webGl = this.webGl;
        const { tile, duration } = this.options;
        const scrollX = ( seconds * tile * 3 / duration ) % tile;
        const scrollY = ( seconds * tile / duration ) % tile;

        // Slow Lissajous path for the light (a lying-down 8).
        const pathX = this.canvasWidth * ( 0.5 + 0.35 * Math.cos( seconds * 0.30 ) );
        const pathY = this.canvasHeight * ( 0.5 + 0.30 * Math.sin( seconds * 0.60 ) );

        const isFollowingPointer = this.options.animate && this.pointerPosition !== null;
        const targetX = isFollowingPointer ? this.pointerPosition!.x : pathX;
        const targetY = isFollowingPointer ? this.pointerPosition!.y : pathY;

        // A lower light gives a tighter highlight, so it sits lower while following the pointer.
        const targetHeight = Math.min( this.canvasWidth, this.canvasHeight ) * ( isFollowingPointer ? 0.22 : 0.35 );

        if ( isNaN( this.lightX ) ) {
            this.lightX = targetX;
            this.lightY = targetY;
            this.lightHeight = targetHeight;
        } else {
            const elapsedSeconds = Math.min( 0.1, Math.max( 0, seconds - this.lastRenderSeconds ) );
            const easing = 1 - Math.exp( -elapsedSeconds * 5 );
            this.lightX += ( targetX - this.lightX ) * easing;
            this.lightY += ( targetY - this.lightY ) * easing;
            this.lightHeight += ( targetHeight - this.lightHeight ) * easing;
        }
        this.lastRenderSeconds = seconds;

        webGl.uniform2f( this.uniformLocations[ 'u_res' ], this.canvasWidth, this.canvasHeight );
        webGl.uniform2f( this.uniformLocations[ 'u_tile' ], tile, tile );
        webGl.uniform2f( this.uniformLocations[ 'u_scroll' ], scrollX, scrollY );
        webGl.uniform2f( this.uniformLocations[ 'u_light' ], this.lightX, this.lightY );
        webGl.uniform1f( this.uniformLocations[ 'u_lightZ' ], this.lightHeight );
        webGl.uniform1f( this.uniformLocations[ 'u_flipGreen' ], this.options.flipGreen ? -1 : 1 );
        webGl.uniform1f( this.uniformLocations[ 'u_exposure' ], this.options.exposure ?? 1 );
        webGl.drawArrays( webGl.TRIANGLE_STRIP, 0, 4 );
    }










    /**
     * Matches the canvas resolution to its on-screen size.
     */
    private resize(): void {
        if ( this.isDestroyed ) {
            return;
        }

        const pixelRatio = window.devicePixelRatio || 1;
        this.canvasWidth = Math.max( 1, this.canvas.clientWidth );
        this.canvasHeight = Math.max( 1, this.canvas.clientHeight );
        this.canvas.width = Math.round( this.canvasWidth * pixelRatio );
        this.canvas.height = Math.round( this.canvasHeight * pixelRatio );
        this.webGl.viewport( 0, 0, this.canvas.width, this.canvas.height );

        if ( this.areTexturesReady && !this.options.animate && this.isRunning ) {
            this.render( 0 );
        }
    }










    /**
     * Loads an image file.
     *
     * @param url The address of the image.
     * @returns The loaded image.
     */
    private loadImage( url: string ): Promise<HTMLImageElement> {
        return new Promise( ( resolve, reject ) => {
            const image = new Image();
            image.onload = () => resolve( image );
            image.onerror = () => reject( new Error( `Failed to load ${url}` ) );
            image.src = url;
        } );
    }










    /**
     * Uploads an image to the graphics card as a repeating texture.
     *
     * @param unit The texture slot to use.
     * @param image The image to upload.
     * @returns The new texture.
     */
    private createTexture( unit: number, image: HTMLImageElement ): WebGLTexture {
        const webGl = this.webGl;
        const texture = webGl.createTexture()!;
        webGl.activeTexture( webGl.TEXTURE0 + unit );
        webGl.bindTexture( webGl.TEXTURE_2D, texture );

        // The normal map holds directions, not colors, so the browser must not convert it.
        webGl.pixelStorei( webGl.UNPACK_COLORSPACE_CONVERSION_WEBGL, webGl.NONE );
        webGl.texImage2D( webGl.TEXTURE_2D, 0, webGl.RGBA, webGl.RGBA, webGl.UNSIGNED_BYTE, image );
        webGl.generateMipmap( webGl.TEXTURE_2D );
        webGl.texParameteri( webGl.TEXTURE_2D, webGl.TEXTURE_MIN_FILTER, webGl.LINEAR_MIPMAP_LINEAR );
        webGl.texParameteri( webGl.TEXTURE_2D, webGl.TEXTURE_MAG_FILTER, webGl.LINEAR );
        webGl.texParameteri( webGl.TEXTURE_2D, webGl.TEXTURE_WRAP_S, webGl.REPEAT );
        webGl.texParameteri( webGl.TEXTURE_2D, webGl.TEXTURE_WRAP_T, webGl.REPEAT );
        return texture;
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
