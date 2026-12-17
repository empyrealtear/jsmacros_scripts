// 脚本名称: 失落城市雷达数据
// 功能介绍: 在Xaero世界地图上显示失落城市雷达数据
// 依赖模组: jsmacros、Xaero地图(Xaero's World Map、MiniMap)、失落城市雷达(LostRadar)、DeceasedCraft# (亡者5.11.21更新)
// 按键绑定：地图界面（H键 显示/隐藏标记、Shift+左键 添加/取消标记、Alt+左键 跳转到建筑战利品表）
// 更新内容: v1.0 初始化脚本
// 更新内容: v1.1 自动记录停留过的建筑区块，允许添加为常驻服务脚本，修复未正确获取维度名
// 更新内容: v1.2 根据成就完成记录显示建筑是否已收集
// 更新内容: v1.3 H键切换标记显示，高亮显示出建筑标记状态，按存档名隔离存储数据
// 更新内容: v1.4 大型建筑按 buildings 数量扩展相邻同名区块，手动标注和自动记录统一处理
// 更新内容: v1.5 大型建筑和普通建筑用不同纹理高亮
// 更新内容: v1.6 改用地图渲染管线，替代 Draw2D 手动绘制，兼容旧存储数据，统一存储到存档(单人)或者脚本目录(多人)
// 更新内容: v1.7 修复公测版小地图锁定北方获取问题，添加高级战利品显示问题
// 更新内容: v1.8 添加悬浮窗区域显示，纹理添加建筑级别
// 更新内容: v1.9 修复ALI缓存路径异常，添加预览战利品模式切换按钮，优化建筑注册提示条件
// 更新内容: v2.0 移除ALI兼容，改为使用dcsharp模组建筑战利品表
// 更新内容: v2.1 调用DCTweaks图标材质，合并大建筑标记，恢复ALI兼容
// 更新内容: v2.2 添加光标换区块查询冷却，缓存雷达数据和大建筑区块簇，以降低BFS查询性能消耗
// 更新内容: v2.3 添加排除未生成区块开关参数、地图界面鼠标移动区块步长

/** 渲染半径（区块） */
const MARKER_RADIUS = 30
/** 排除未生成区块，开启则跳过地图未记录过的区块 */
const EXCLUDE_UNLOADED_CHUNKS = false
/** 鼠标移动最少区块数，离上次触发刷新坐标距离低于步长不触发雷达刷新 */
const MOUSE_MOVE_MIN_CHUNK_STEP = 3
/** 正则过滤，通过名称与建筑id过滤出需要展示的建筑标记 */
let NAME_FILTER = null
// NAME_FILTER = /multi_/ // 仅显示多区块建筑

const scriptName = file.getName().replace(/\.(js|ts)$/, '')
const _session = `${scriptName}:session`
const _enabled = `${scriptName}:enabled`
const session = GlobalVars.incrementAndGetInt(_session)
const _listener = {
    tick: null, counter: 0, step: 3, offHandle: null,
    on(handle) {
        this.tick = JsMacros.on('Tick', JavaWrapper.methodToJava(() => {
            if (!isEnabled()) return this.off()
            if (++this.counter % this.step != 0) return
            handle?.()
        }))
        return this
    },
    off() { this.offHandle?.(); this.tick && JsMacros.off(this.tick); this.tick = null; return this }
}
const mclog = (msg, color = 7) => Chat.log(`§7[§5${scriptName}§7] §${(color % 16).toString(16)}${msg}`)
const isEnabled = () => GlobalVars.getBoolean(_enabled) && GlobalVars.getInt(_session) == session
const toggleEnabled = (v) => mclog(GlobalVars.putBoolean(_enabled, v ?? !isEnabled()) ? "启用" : "关闭")
const _dev = false

/** 反射工具 @template T */
class DeobfRef {
    /** 探测类名
     * @param {string[]} names 候选名
     * @returns {string?}
     */
    static className(...names) {
        for (const n of names)
            try { return Reflection.getClass(n).getName() } catch { }
        return null
    }
    /**
     * 探测字段名
     * @param {string} cls
     * @param {string[]} names 候选名
     * @returns {string?}
     */
    static fieldName(cls, ...names) {
        const fields = Reflection.getClass(cls).getDeclaredFields()
        for (let n of names)
            for (let m of fields)
                if (m.getName() === n) return n
        return null
    }
    /**
     * 探测方法名
     * @param {string} cls
     * @param {string[]} names 候选名
     * @returns {string?}
     */
    static methodName(cls, ...names) {
        const methods = Reflection.getClass(cls).getDeclaredMethods()
        for (let n of names)
            for (let m of methods)
                if (m.getName() === n) return n
        return null
    }
    /**
     * 按顺序尝试加载类，返回第一个成功的
     * @template {string} C
     * @param {C[]} class_names
     * @returns {GetJava.Type$Graal<C>?}
     */
    static type(...class_names) {
        for (let item of class_names)
            try { return Java.type(item) } catch { }
        return null
    }
    /**
     * 获取类并包装为 DeobfRef
     * @template {string} C
     * @param {C[]} class_names
     * @returns {DeobfRef<C>?}
     */
    static class(...class_names) {
        let type = this.type(...class_names)
        return type ? new this(type) : null
    }

    /** @param {T} v 被反射包装的对象或 Java 类 */
    constructor(v) {
        /** @type {T} */
        this.target = v
        /** @type {Packages.org.joor.Reflect} */
        this.reflect = Reflection.getReflect(this.target)
    }

    /** @returns {string} 类名 */
    get classname() { return Reflection.getClassName(this.target) }
    /** @returns {GetJava.Type$Graal<T>} Graal 版 Java 类 */
    get type() { return Java.type(this.classname) }
    /** @returns {JavaClass<T>} 反射版 Java 类 */
    get class() { try { return Reflection.getClass(this.classname) } catch { return null } }
    /** @returns {string[]} 所有字段名（缓存） */
    get fields() { return this._fields ??= this.class?.getDeclaredFields().map(v => v.getName()) ?? [] }
    /** @returns {string[]} 所有方法名（缓存） */
    get methods() { return this._methods ??= this.class?.getDeclaredMethods().map(v => v.getName()) ?? [] }
    /** @returns {JavaClass<any>} 父类 */
    get parent() { return this.class?.getSuperclass() }

    /**
     * 获取第一个存在的字段名
     * @param {string[]} names 候选字段名（按优先级）
     * @returns {string?}
     */
    fieldName(...names) {
        for (let name of names)
            if (this.fields.includes(name)) return name
        return null
    }
    /**
     * 获取字段值
     * @param {string[]} names 候选字段名（按优先级）
     * @returns {*} 字段值；未找到返回 null
     */
    get(...names) {
        let name = this.fieldName(...names)
        if (name)
            try { return this.reflect.field(name).get() }
            catch { return this.target[name] }
        return null
    }
    /**
     * 设置字段值
     * @param {*} value 新值
     * @param {string[]} names 候选字段名（按优先级）
     * @returns {*} 设置后的字段值；未找到返回 null
     */
    set(value, ...names) {
        let name = this.fieldName(...names)
        if (name)
            try { return this.reflect.set(name, value).get() }
            catch { return this.target[name] = value, this.target[name] }
        return null
    }
    /**
     * 获取第一个存在的方法名
     * @param {string[]} method_names 候选方法名（按优先级）
     * @returns {string?}
     */
    methodName(...method_names) {
        for (let name of method_names)
            if (this.methods.includes(name))
                return name
        return null
    }
    /**
     * 按方法名调用
     * @param {string} method_name 方法名
     * @param {*[]} args 参数列表
     * @returns {*} 方法返回值
     */
    invoke(method_name, ...args) {
        try {
            return args.length == 0 ?
                this.reflect.call(method_name).get() :
                this.reflect.call(method_name, ...args).get()
        } catch {
            return this.target[method_name]?.(...args)
        }
    }
    /**
     * 按候选方法名调用
     * @param {string[]} method_names 候选方法名（按优先级）
     * @param {*[]} args 参数列表
     * @returns {*} 方法返回值；未找到返回 null
     */
    call(method_names, ...args) {
        let name = this.methodName(...method_names)
        return name ? this.invoke(name, ...args) : null
    }
}

/** @type {GetJava.Type$Graal<ChunkPos>} */
const ChunkPos = DeobfRef.type('net.minecraft.world.level.ChunkPos',
    'net.minecraft.class_1923', 'net.minecraft.util.math.ChunkPos', 'net.minecraft.src.C_1560_')
/** @type {GetJava.Type$Graal<ResourceLocation>} */
const ResourceLocation = DeobfRef.type('net.minecraft.resources.ResourceLocation',
    'net.minecraft.class_2960', 'net.minecraft.util.Identifier', 'net.minecraft.src.C_5265_')
/** @type {GetJava.Type$Graal<ItemStackHelper>} */
const ItemStackHelper = DeobfRef.type('xyz.wagyourtail.jsmacros.client.api.helpers.inventory.ItemStackHelper')
/** @type {GetJava.Type$Graal<mcjty.lostradar.data.ClientMapData>} @link {https://github.com/McJtyMods/LostRadar} */
const ClientMapData = DeobfRef.type('mcjty.lostradar.data.ClientMapData')?.getData()
/** 长类名集中管理 */
const ModImport = {
    // === Java 标准 ===
    Object: 'java.lang.Object', Double: 'java.lang.Double', Boolean: 'java.lang.Boolean', Float: 'java.lang.Float',
    String: 'java.lang.String', ArrayList: 'java.util.ArrayList', Collections: 'java.util.Collections',
    Iterator: 'java.util.Iterator', Function: 'java.util.function.Function', Throwable: 'java.lang.Throwable',
    // === MC 类（探测） ===
    GuiGraphics: DeobfRef.className(
        'net.minecraft.client.gui.GuiGraphics', 'net.minecraft.class_332',
        'net.minecraft.client.gui.DrawContext', 'net.minecraft.src.C_279497_'),
    BufferSource: DeobfRef.className(
        'net.minecraft.client.renderer.MultiBufferSource$BufferSource', 'net.minecraft.class_4597$class_4598',
        'net.minecraft.client.render.VertexConsumerProvider$Immediate', 'net.minecraft.src.C_4139_$C_4140_'),
    Minecraft: DeobfRef.className(
        'net.minecraft.client.Minecraft', 'net.minecraft.class_310',
        'net.minecraft.client.MinecraftClient', 'net.minecraft.src.C_3391_'),
    Renderable: DeobfRef.className(
        'net.minecraft.client.gui.components.Renderable', 'net.minecraft.class_4068',
        'net.minecraft.client.gui.Drawable', 'net.minecraft.src.C_252359_'),
    // === Xaero 小地图 ===
    Minimap: 'xaero.minimap.XaeroMinimap',
    MiniLocation: 'xaero.hud.minimap.element.render.MinimapElementRenderLocation',
    MiniInfo: 'xaero.hud.minimap.element.render.MinimapElementRenderInfo',
    MiniProvider: 'xaero.hud.minimap.element.render.MinimapElementRenderProvider',
    MiniReader: 'xaero.hud.minimap.element.render.MinimapElementReader',
    MiniRenderer: 'xaero.hud.minimap.element.render.MinimapElementRenderer',
    MiniRendererHandler: 'xaero.hud.minimap.element.render.MinimapElementRendererHandler',
    MiniFBO: 'xaero.common.minimap.render.MinimapFBORenderer',
    MiniTextureProvider: 'xaero.common.graphics.renderer.multitexture.MultiTextureRenderTypeRendererProvider',
    // === Xaero 世界地图 ===
    WorldMap: 'xaero.map.WorldMap',
    WorldLocation: 'xaero.map.element.render.ElementRenderLocation',
    WorldInfo: 'xaero.map.element.render.ElementRenderInfo',
    WorldProvider: 'xaero.map.element.render.ElementRenderProvider',
    WorldReader: 'xaero.map.element.render.ElementReader',
    WorldRenderer: 'xaero.map.element.render.ElementRenderer',
    WorldTextureProvider: 'xaero.map.graphics.renderer.multitexture.MultiTextureRenderTypeRendererProvider',
}
/** 动态类构建工厂（小地图 + 世界地图） */
class ModBuilder {
    static package = 'xyz.wagyourtail.jsmacros.core.library.impl.classes.proxypackage.'
    static namespace = 'XaeroOverlay'
    static suffix = _dev ? `_${Date.now()}` : ''
    /** 共用 Element 短名 */
    static Element = `${this.namespace}_Element${this.suffix}`
    static Context = `${this.namespace}_Context${this.suffix}`
    /** 小地图短名 */
    static MINIMAP = {
        Provider: `${this.namespace}_MinimapProvider${this.suffix}`,
        Reader: `${this.namespace}_MinimapReader${this.suffix}`,
        Renderer: `${this.namespace}_MinimapRenderer${this.suffix}`,
    }
    /** 世界地图短名 */
    static WORLDMAP = {
        Provider: `${this.namespace}_WorldMapProvider${this.suffix}`,
        Reader: `${this.namespace}_WorldMapReader${this.suffix}`,
        Renderer: `${this.namespace}_WorldMapRenderer${this.suffix}`,
    }
    static className(name) { return this.package + name }
    static load(name) { try { return Reflection.getClassFromClassBuilderResult(name) } catch { return null } }
    /** 构建类
     * @template {string} C
     * @param {{ name:C, extend:string, fields:string[], constructors:string[], methods:string[] }} opts 
     * @returns {JavaClass<C>}
     */
    static builder(opts) {
        const { name, extend, fields, constructors, methods } = opts
        let builder = Reflection.createClassBuilder(name, Java.type(extend ?? 'java.lang.Object'))
        fields?.forEach(v => builder.addField(v))
        constructors?.forEach(v => builder.addConstructor(v))
        methods?.forEach(v => builder.addMethod(v))
        return builder.finishBuildAndFreeze()
    }
    /** 
     * @typedef {Object} XaeroElement
     * @prop {int} x @prop {int} z @prop {int} color @prop {int} size @prop {boolean} large 
     * @prop {double} scale  @prop {boolean} enabled @prop {Function} render
     * @prop {()=>double} centerX @prop {()=>double} centerZ @prop {()=>string} displayName
     */
    /**  @returns {JavaClass<XaeroElement>} */
    static createElementClass() {
        const name = this.Element
        const { String, Function } = ModImport
        return this.load(name) ?? this.builder({
            name: name, fields: [
                `public int x;`, `public int z;`, `public int color = 0;`,
                `public int size = 16;`, `public boolean large = false;`,
                `public ${Function} render = null;`,
            ], constructors: [`public ${name}(int x, int z, int color, int size, boolean large, ${Function} render) {
                this.x = x; this.z = z; this.color = color; this.size = size; this.large = large; this.render = render;
            }`], methods: [
                `public double centerX() { return (this.x + 0.5) * 16.0; }`,
                `public double centerZ() { return (this.z + 0.5) * 16.0; }`,
                `public ${String} displayName() { return x + "," + z; }`,
            ]
        })
    }
    /**
     * @typedef {Object} XaeroContext
     * @prop {Packages.java.util.ArrayList<XaeroElement>} elements
     * @prop {double} scale @prop {boolean} enabled
     */
    /**  @returns {JavaClass<XaeroContext>} */
    static createContextClass() {
        const name = this.Context
        const { ArrayList } = ModImport
        return this.load(name) ?? this.builder({
            name: name, fields: [
                `public ${ArrayList} elements = new ${ArrayList}();`,
                `public double scale = 1.0;`, `public boolean enabled = true;`,
            ],
        })
    }
    static createProviderClass(name, extend, location) {
        const { Object, Iterator, Collections, ArrayList, Minecraft } = ModImport
        let element = this.className(this.Element)
        let context = this.className(this.Context)
        const mcGet = DeobfRef.methodName(Minecraft, 'getInstance', 'method_1551', 'm_91087_')
        const mcPlayerField = DeobfRef.fieldName(Minecraft, 'player', 'field_1724', 'f_91074_')
        const entityCls = DeobfRef.className('net.minecraft.world.entity.Entity',
            'net.minecraft.class_1297', 'net.minecraft.entity.Entity', 'net.minecraft.src.C_507_')
        const pGetX = DeobfRef.methodName(entityCls, 'getX', 'method_23317', 'm_20185_')
        const pGetZ = DeobfRef.methodName(entityCls, 'getZ', 'method_23321', 'm_20189_')
        const MINI_MAX_DIST = 180
        return this.load(name) ?? this.builder({
            name: name, extend: extend, fields: [`public ${Iterator} iterator = ${Collections}.emptyIterator();`],
            methods: [
                `public void begin(${location} loc, ${Object} ctx) {
                    ${context} context = (${context}) ctx;
                    if (loc != ${location}.OVER_MINIMAP)
                        return this.iterator = new ${ArrayList}(((${context}) ctx).elements).iterator();
                    ${ArrayList} filtered = new ${ArrayList}();
                    ${Minecraft} mc = ${Minecraft}.${mcGet}();
                    if (mc != null && mc.${mcPlayerField} != null) {
                        double px = mc.${mcPlayerField}.${pGetX}(); double pz = mc.${mcPlayerField}.${pGetZ}();
                        double maxDistSq = java.lang.Math.pow(${MINI_MAX_DIST} / context.scale, 2.0);
                        ${ArrayList} elements = context.elements;
                        for (int i = 0; i < elements.size(); i++) {
                            ${element} el = (${element}) elements.get(i);
                            if (el == null) continue;
                            double dx = el.centerX() - px; double dz = el.centerZ() - pz;
                            if (dx * dx + dz * dz <= maxDistSq) filtered.add(el);
                        }
                    }
                    this.iterator = filtered.iterator();
                }`,
                `public boolean hasNext(${location} loc, ${Object} ctx) { return this.iterator.hasNext(); }`,
                `public ${Object} getNext(${location} loc, ${Object} ctx) {
                    return this.iterator.hasNext() ? this.iterator.next() : null;}`,
                `public void end(${location} loc, ${Object} ctx) { this.iterator = ${Collections}.emptyIterator(); }`,
            ]
        })
    }
    static createReaderClass(name, extend, location) {
        const { Object, String, Minecraft } = ModImport
        let elm = this.className(this.Element)
        let ctx = this.className(this.Context)
        return this.load(name) ?? this.builder({
            name: name, extend: extend, methods: [
                `public boolean isHidden(${Object} e, ${Object} c) { return e == null; }`,
                `public double getRenderX(${Object} e, ${Object} c, float p) { return ((${elm}) e).centerX(); }`,
                `public double getRenderY(${Object} e, ${Object} c, float p) { return 0.0; }`,
                `public double getRenderZ(${Object} e, ${Object} c, float p) { return ((${elm}) e).centerZ(); }`,
                `public int getInteractionBoxLeft(${Object} e, ${Object} c, float p) { return (int) -((${elm}) e).size / 2; }`,
                `public int getInteractionBoxRight(${Object} e, ${Object} c, float p) { return (int) ((${elm}) e).size / 2; }`,
                `public int getInteractionBoxTop(${Object} e, ${Object} c, float p) { return (int) -((${elm}) e).size / 2; }`,
                `public int getInteractionBoxBottom(${Object} e, ${Object} c, float p) { return (int) ((${elm}) e).size / 2; }`,
                `public int getRenderBoxLeft(${Object} e, ${Object} c, float p) { return (int) -((${elm}) e).size / 2; }`,
                `public int getRenderBoxRight(${Object} e, ${Object} c, float p) { return (int) ((${elm}) e).size / 2; }`,
                `public int getRenderBoxTop(${Object} e, ${Object} c, float p) { return (int) -((${elm}) e).size / 2; }`,
                `public int getRenderBoxBottom(${Object} e, ${Object} c, float p) { return (int) ((${elm}) e).size / 2; }`,
                `public int getLeftSideLength(${Object} e, ${Minecraft} mc) { return ((${elm}) e).size; }`,
                `public ${String} getMenuName(${Object} e) { return ((${elm}) e).displayName(); }`,
                `public ${String} getFilterName(${Object} e) { return this.getMenuName(e); }`,
                `public int getMenuTextFillLeftPadding(${Object} e) { return 0; }`,
                `public int getRightClickTitleBackgroundColor(${Object} e) { return ((${elm}) e).color; }`,
                `public boolean shouldScaleBoxWithOptionalScale() { return false; }`,
                `public float getBoxScale(${location} loc, ${Object} e, ${Object} c) { return (float) ((${ctx}) c).scale; }`,
                `public boolean isInteractable(${location} location, ${Object} element) { return true; }`,
            ]
        })
    }
    static createMinimapProviderClass() {
        return this.createProviderClass(this.MINIMAP.Provider, ModImport.MiniProvider, ModImport.MiniLocation)
    }
    static createMinimapReaderClass() {
        return this.createReaderClass(this.MINIMAP.Reader, ModImport.MiniReader, ModImport.MiniLocation)
    }
    static createMinimapRendererClass() {
        const name = this.MINIMAP.Renderer
        const {
            MiniRenderer, MiniLocation, MiniInfo, BufferSource, MiniTextureProvider,
            Object, GuiGraphics, Double, Boolean, Throwable
        } = ModImport
        let element = this.className(this.Element)
        let context = this.className(this.Context)
        let reader = this.className(this.MINIMAP.Reader)
        let provider = this.className(this.MINIMAP.Provider)
        return this.load(name) ?? this.builder({
            name: name, extend: MiniRenderer,
            constructors: [`public ${name}(${context} ctx) { super(new ${reader}(), new ${provider}(), ctx); }`],
            methods: [
                `public boolean shouldRender(${MiniLocation} loc) {
                    return loc == ${MiniLocation}.OVER_MINIMAP && ((${context}) this.context).enabled; }`,
                `public int getOrder() { return 0; }`,
                `public void preRender(${MiniInfo} info, ${BufferSource} buf, ${MiniTextureProvider} tex) {
                    ((${context}) this.context).scale = xaero.common.HudMod.INSTANCE.getMinimap().getMinimapFBORenderer().getZoom();
                }`,
                `public void postRender(${MiniInfo} info, ${BufferSource} buf, ${MiniTextureProvider} tex) {}`,
                `public boolean renderElement(
                        ${Object} el, boolean hovered, boolean highlighted, double depth, float screenSizeBasedScale,
                        double localX, double localY, ${MiniInfo} info, ${GuiGraphics} graphics, ${BufferSource} buf) {
                    if (el == null || graphics == null || info == null) return false;
                    if (!((${context}) this.context).enabled) return false;
                    ${element} e = (${element}) el;
                    if (e.render == null) return false;
                    double scale = ((${context}) this.context).scale;
                    if (!${Double}.isFinite(scale) || scale <= 0.0 || scale > 64.0) scale = 1.0;
                    try {
                        ${Object}[] args = new ${Object}[] {
                            graphics, el, info, ${Double}.valueOf(localX), ${Double}.valueOf(localY),
                            ${Double}.valueOf(scale), ${Boolean}.FALSE, ${Boolean}.valueOf(hovered)
                        };
                        ${Object} result = e.render.apply(args);
                        return (result instanceof ${Boolean}) && ((${Boolean}) result).booleanValue();
                    } catch (${Throwable} t) { return false; }
                }`,
            ]
        })
    }
    static createWorldMapProviderClass() {
        return this.createProviderClass(this.WORLDMAP.Provider, ModImport.WorldProvider, ModImport.WorldLocation)
    }
    static createWorldMapReaderClass() {
        return this.createReaderClass(this.WORLDMAP.Reader, ModImport.WorldReader, ModImport.WorldLocation)
    }
    static createWorldMapRendererClass() {
        const name = this.WORLDMAP.Renderer
        const {
            WorldRenderer, WorldLocation, WorldInfo, BufferSource, WorldTextureProvider,
            Object, GuiGraphics, Double, Float, Boolean, Throwable
        } = ModImport
        let element = this.className(this.Element)
        let context = this.className(this.Context)
        let reader = this.className(this.WORLDMAP.Reader)
        let provider = this.className(this.WORLDMAP.Provider)
        return this.load(name) ?? this.builder({
            name: name, extend: WorldRenderer,
            constructors: [`public ${name}(${context} ctx) { super(ctx, new ${provider}(), new ${reader}()); }`],
            methods: [
                `public boolean shouldRender(${WorldLocation} location, boolean shadow) { return true; }`,
                `public int getOrder() { return 0; }`,
                `public boolean shouldBeDimScaled() { return false; }`,
                `public void preRender(${WorldInfo} info, ${BufferSource} buf, ${WorldTextureProvider} rp, boolean shadow) {
                    ((${context}) this.context).scale = info.scale;
                }`,
                `public void postRender(${WorldInfo} info, ${BufferSource} buf, ${WorldTextureProvider} rp, boolean shadow) {}`,
                `public void renderElementShadow(${Object} e, boolean h, float os, double px, double py,
                    ${WorldInfo} info, ${GuiGraphics} g, ${BufferSource} buf, ${WorldTextureProvider} rp) {}`,
                `public boolean renderElement(
                        ${Object} element, boolean hovered, double optionalDepth, float optionalScale,
                        double partialX, double partialY, ${WorldInfo} info, ${GuiGraphics} graphics,
                        ${BufferSource} bufferSource, ${WorldTextureProvider} rendererProvider) {
                    if (!((${context}) this.context).enabled) return false;
                    ${element} el = (${element}) element;
                    if (el.render == null) return false;
                    try {
                        double scale = info.scale;
                        ${Object}[] args = new ${Object}[] {
                            graphics, el, info, ${Double}.valueOf(partialX), ${Double}.valueOf(partialY),
                            ${Double}.valueOf(scale), ${Boolean}.TRUE, ${Boolean}.valueOf(hovered)
                        };
                        ${Object} result = el.render.apply(args);
                        return (result instanceof ${Boolean}) && ((${Boolean}) result).booleanValue();
                    } catch (${Throwable} t) { return false; }
                }`,
            ]
        })
    }
}
/** 渲染层管理器（小地图 + 世界地图） */
class XaeroOverlayManager {
    /** @typedef {net.minecraft.network.chat.Component} Component */
    constructor() {
        /** @type {JavaClass<XaeroElement>?} 共用类 */
        this.ElementCls = null
        /** @type {JavaClass<XaeroElement>?} 共用类 */
        this.ContextCls = null

        /** @type {boolean} 小地图是否已注册 */
        this.minimapInited = false
        /** @type {xaero.hud.minimap.element.render.over.MinimapElementOverMapRendererHandler?} 小地图Handler实例 */
        this.minimapHandler = null
        /** @type {XaeroContext?} 小地图 Context 实例 */
        this.minimapContext = null
        /** @type {object?} 小地图 Renderer 实例 */
        this.minimapRenderer = null

        /** @type {boolean} 世界地图是否已注册 */
        this.worldMapInited = false
        /** @type {xaero.map.element.MapElementRenderHandler?} 世界地图Handler 实例 */
        this.worldMapHandler = null
        /** @type {XaeroContext?} 世界地图 Context 实例 */
        this.worldMapContext = null
        /** @type {object?} 世界地图 Renderer 实例 */
        this.worldMapRenderer = null
    }

    /** 注册小地图渲染层 */
    registerMinimap() {
        if (this.minimapInited) return this
        this.minimapHandler = Java.type(ModImport.Minimap).instance.getMinimap().getOverMapRendererHandler()
        ModBuilder.createMinimapProviderClass()
        ModBuilder.createMinimapReaderClass()
        const rendererCls = ModBuilder.createMinimapRendererClass()
        this.minimapContext = Reflection.newInstance(this.ContextCls)
        this.minimapRenderer = Reflection.newInstance(rendererCls, this.minimapContext)
        this.minimapHandler.add(this.minimapRenderer)
        this.minimapInited = true
        return this
    }
    /** 注册世界地图渲染层 */
    registerWorldMap() {
        if (this.worldMapInited) return this
        this.worldMapHandler = Java.type(ModImport.WorldMap).mapElementRenderHandler
        ModBuilder.createWorldMapProviderClass()
        ModBuilder.createWorldMapReaderClass()
        const rendererCls = ModBuilder.createWorldMapRendererClass()
        this.worldMapContext = Reflection.newInstance(this.ContextCls)
        this.worldMapRenderer = Reflection.newInstance(rendererCls, this.worldMapContext)
        this.worldMapHandler.add(this.worldMapRenderer)
        this.worldMapInited = true
        return this
    }
    /** 注册所有渲染层 */
    register() {
        this.ElementCls = ModBuilder.createElementClass()
        this.ContextCls = ModBuilder.createContextClass()
        this.registerMinimap()
        this.registerWorldMap()
        mclog('地图渲染层已注册')
        return this
    }
    /** 从渲染管线移除 */
    unregister() {
        if (this.minimapInited) {
            const f = Reflection.getDeclaredField(Reflection.getClass(ModImport.MiniRendererHandler), 'renderers')
            f.setAccessible(true)
            f.get(this.minimapHandler).remove(this.minimapRenderer)
            this.minimapInited = false
            this.minimapRenderer = this.minimapContext = null
        }
        if (this.worldMapInited) {
            const f = this.worldMapHandler.getClass().getDeclaredField('renderers')
            f.setAccessible(true)
            if (f != null) f.get(this.worldMapHandler).remove(this.worldMapRenderer)
            this.worldMapInited = false
            this.worldMapRenderer = this.worldMapContext = null
        }
        mclog('渲染层已卸载')
        return true
    }
    /**
     * 添加一个高亮元素
     * @param {number} cx X
     * @param {number} cz Z
     * @param {number} [color=0x80FF0000] ARGB 颜色
     * @param {number} [size=16] 尺寸（方块单位）
     * @param {boolean} [large=false] 是否大型建筑
     * @param {Function?} [render=null] 元素渲染回调
     * @returns {object} 元素实例
     */
    add(cx, cz, color = 0x80FF0000, size = 16, large = false, render = null) {
        if (!this.minimapInited && !this.worldMapInited) throw new Error('XaeroOverlayManager 未 register')

        const ElementCls = this.ElementCls
        const el = Reflection.newInstance(ElementCls, cx | 0, cz | 0, color | 0, size | 0, !!large, render)
        this.minimapInited && this.minimapContext.elements.add(el)
        this.worldMapInited && this.worldMapContext.elements.add(el)
        return el
    }
    /**
     * 移除一个元素
     * @param {object} handle addElement 返回的元素实例
     * @returns {boolean} 是否移除成功
     */
    remove(handle) {
        if (!handle) return false
        let removed = false
        if (this.minimapInited) removed = this.minimapContext.elements.remove(handle) || removed
        if (this.worldMapInited) removed = this.worldMapContext.elements.remove(handle) || removed
        return removed
    }
    /** 清空所有元素 */
    clear() {
        this.minimapInited && this.minimapContext.elements.clear()
        this.worldMapInited && this.worldMapContext.elements.clear()
    }
    setEnabled(v) {
        if (this.minimapInited) this.minimapContext.enabled = v
        if (this.worldMapInited) this.worldMapContext.enabled = v
        return v
    }
    isEnabled() {
        return (this.minimapInited && this.minimapContext.enabled)
            || (this.worldMapInited && this.worldMapContext.enabled)
    }
    toggle() { return this.setEnabled(!this.isEnabled()) }
}
/** Xaero 世界地图屏幕的坐标转换封装 */
class WorldMap {
    /** @param {IScreen} screen */
    constructor(screen) {
        /** @type {IScreen} */ this.raw = screen
        /** @type {Packages.org.joor.Reflect} */ this.target = Reflection.getReflect(screen)
    }
    /** @returns {number} 屏幕宽（GUI 缩放坐标） */
    get width() { return (Hud.getWindowWidth() / Hud.getScaleFactor()) | 0 }
    /** @returns {number} 屏幕高（GUI 缩放坐标） */
    get height() { return (Hud.getWindowHeight() / Hud.getScaleFactor()) | 0 }
    /** @returns {number} 地图缩放比例 */
    get mapScale() { return this.target.get('scale') }
    /** @returns {number} 地图缩放比例 */
    get userScale() { return this.target.get('userScale') }
    /** @returns {string} 鼠标所在维度 */
    get mouseBlockDim() { return this.target.get('mouseBlockDim') }
    /** @returns {number} 鼠标所在方块坐标 */
    get mouseBlockPosX() { return this.target.get('mouseBlockPosX') }
    /** @returns {number} 鼠标所在方块坐标 */
    get mouseBlockPosY() { return this.target.get('mouseBlockPosY') }
    /** @returns {number} 鼠标所在方块坐标 */
    get mouseBlockPosZ() { return this.target.get('mouseBlockPosZ') }
    /** @returns {number} 地图中心方块坐标 */
    get cameraX() { return this.target.get('cameraX') }
    /** @returns {number} 地图中心方块坐标 */
    get cameraZ() { return this.target.get('cameraZ') }
    /** @returns {MapProcessor} 地图进程 */
    get mapProcessor() { return this.target.get('mapProcessor') }
    /** @returns {int} 地图当前显示层级 */
    get caveLayer() { return this.mapProcessor.getCurrentCaveLayer() }
    /** @returns {ResourceKey<Biome>} 地图纹理群系 */
    getBiomeFromTexture(caveLayer, x, z) {
        let textureLevel = 0
        let userScale = this.userScale
        if (userScale < 1)
            textureLevel = Math.min(Math.floor(Math.log(1 / userScale) / Math.log(2)), 3)
        let leveledRegionShift = 9 + textureLevel
        let mouseRegX = x >> leveledRegionShift, mouseRegZ = z >> leveledRegionShift
        let reg = this.mapProcessor.getLeveledRegion(caveLayer, mouseRegX, mouseRegZ, textureLevel)
        if (!reg || !reg.hasTextures()) return null

        let maxRegBlockCoord = (1 << leveledRegionShift) - 1
        let mouseRegPixelX = (x & maxRegBlockCoord) >> textureLevel
        let mouseRegPixelZ = (z & maxRegBlockCoord) >> textureLevel
        let debugTextureX = (x >> leveledRegionShift - 3) & 7
        let debugTextureY = (z >> leveledRegionShift - 3) & 7

        let tex = reg.getTexture(debugTextureX, debugTextureY)
        if (!tex) return null;

        let pixelInsideTexX = mouseRegPixelX & 63
        let pixelInsideTexZ = mouseRegPixelZ & 63
        return tex.getBiome(pixelInsideTexX, pixelInsideTexZ)
    }

    /** @returns {number} 每世界方块对应的屏幕像素 */
    scale() { return this.mapScale / Hud.getScaleFactor() }
    /** 世界长度 → 屏幕像素 @param {number} [length=1] @returns {number} */
    toSize(length) { return (length ?? 1) * this.scale() }
    /** 世界 X → 屏幕 X @param {number} x @returns {number} */
    toX(x) { return Math.round(this.width / 2 + this.toSize(x - this.cameraX)) }
    /** 世界 Z → 屏幕 Y @param {number} y @returns {number} */
    toY(y) { return Math.round(this.height / 2 + this.toSize(y - this.cameraZ)) }
    /** 世界长度 → 屏幕整数像素 @param {number} length @returns {number} */
    toLength(length) { return Math.round(this.toSize(length ?? 1)) }
    /** 鼠标屏幕 X @returns {number} */
    mouseX() { return this.toX(this.mouseBlockPosX) }
    /** 鼠标屏幕 Y @returns {number} */
    mouseY() { return this.toY(this.mouseBlockPosZ) }
}

/** 事件
 * @typedef {Packages.xyz.wagyourtail.jsmacros.api.math.Pos2D} type_pos2d
 * @typedef {Packages.xyz.wagyourtail.jsmacros.api.math.Vec2D} type_vec2d
 * @typedef {{timestamp:number,interval:number,mouse:type_pos2d}} eventCache
 * @typedef {'holding'|'pressed'|'released'} enum_keyState
 */
class Event {
    /** @constant @type {number} 判定属于拖拽的鼠标最短拖拽距离 */
    static DRAG_LIMIT = 1
    /** @constant @type {number} 判定属于拖拽的鼠标最短拖拽距离 */
    static DBCLICK_INTERVAL = 300
    /** @constant @type {Key} 左键 */
    static LEFTCLICK = 'key.mouse.left'
    /** @constant @type {Key} 右键 */
    static RIGHTCLICK = 'key.mouse.right'
    /** @constant @type {Key} 中键 */
    static MIDCLICK = 'key.mouse.middle'
    /** @constant @type {Key} 左 Shift */
    static SHIFT = 'key.keyboard.left.shift'
    /** @constant @type {Key} 左 Alt */
    static ALT = 'key.keyboard.left.alt'
    /** @constant @type {Key} H 键 */
    static KEY_H = 'key.keyboard.h'

    /** @type {Record<Key,eventCache>} */
    static cache = {}
    /** @type {Key[]} 最近按键 */
    static latest = []
    /** 更新缓存 @param {Key} key @param {eventCache} props */
    static update(key, props) { Event.cache[key] = { ...Event.cache[key], ...props } }

    constructor() {
        /** @type {number} 时间戳 */
        this.timestamp = Date.now()
        /** @type {type_pos2d} 鼠标坐标 */
        this.mouse = PositionCommon.createPos(Hud.getMouseX(), Hud.getMouseY())
        /** @type {Key[]} 本次按键 */
        this.keys = Array.from(KeyBind.getPressedKeys())
        /** @type {Record<Key,{state:enum_keyState,cache:eventCache}>} 按键状态 */
        this.keyStates = {}
        /** @type {boolean} 消费标记 */
        this.consumed = false
        let latest = new Set(Event.latest)
        let all_keys = new Set(this.keys.concat(latest))
        for (let key of all_keys) {
            let isPressed = this.keys.includes(key)
            let wasPressed = latest.has(key)
            if (isPressed) {
                if (wasPressed) {
                    this.keyStates[key] = { state: 'holding', cache: Event.cache[key] }
                } else {
                    let cache = Event.cache[key]
                    Event.cache[key] = {
                        timestamp: this.timestamp,
                        interval: cache ? this.timestamp - cache.timestamp : -1,
                        mouse: this.mouse
                    }
                    this.keyStates[key] = { state: 'pressed', cache: Event.cache[key] }
                }
            } else {
                if (wasPressed)
                    this.keyStates[key] = { state: 'released', cache: Event.cache[key] }
            }
        }
        Event.latest = [...this.keys]
    }
    /** 获取拖拽向量 @param {Key} button 拖拽按键，默认左键 @returns {type_vec2d?} */
    drag(button = Event.LEFTCLICK) {
        let kv = this.keyStates[button]
        if (kv && kv.state == 'holding') {
            let vec = kv.cache.mouse.toReverseVector(this.mouse)
            if (vec.getMagnitude() > Event.DRAG_LIMIT) return vec
        }
        return null
    }
    /** 触发单击 @param {Key} button 触发按键，默认左键 @returns {boolean} */
    click(button = Event.LEFTCLICK) {
        return this.keyStates[button]?.state == 'pressed'
    }
    /** 触发双击 @param {Key} button 触发按键，默认左键 @returns {boolean} */
    dbclick(button = Event.LEFTCLICK) {
        let kv = this.keyStates[button]
        return kv?.state == 'pressed'
            && kv.cache?.interval > 0
            && kv.cache?.interval <= Event.DBCLICK_INTERVAL
    }
    /** 停止事件 */
    stopPropagation() { this.consumed = true }
}
/** 事件池 */
class EventBus {
    constructor() {
        /** @type {any?} JsMacros Tick 监听 id */
        this.tick = null
        /** @type {Record<string, {handle:(event:Event)=>void, clickTimer?:number}>} tick事件池 */
        this.events = {}
    }
    /** 生成事件监听ID @returns {string} */
    static uuid() {
        return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
            let r = (Math.random() * 16) | 0
            let v = c === 'y' ? (r & 0x3) | 0x8 : r
            return v.toString(16)
        })
    }
    /** 启动 Tick 监听（每 tick 创建一个 Event 并分发给所有监听） */
    start() {
        if (this.tick) return
        this.tick = JsMacros.on('Tick', JavaWrapper.methodToJava(() => {
            let event = new Event()
            for (let key in this.events) {
                let rec = this.events[key]
                if (!rec?.handle) continue
                try {
                    if (!rec.clickTimer)
                        rec.handle(event)
                    else if (rec.clickTimer <= Date.now()) {
                        let handle = rec.handle
                        this.remove(key)
                        handle(event)
                    }
                } catch (e) {
                    // Chat.log(`[EventBus] handler 异常: ${e}`)
                }
            }
        }))
    }
    /** 注册持续监听器
     * @param {(event:Event)=>void} handle 回调
     * @returns {string} 监听ID
     */
    addListener(handle) {
        let key = `tick-${EventBus.uuid()}`
        this.events[key] = { handle: handle }
        return key
    }
    /**
     * 注册一次性定时回调（到点触发后自动移除）
     * @param {(event:Event)=>void} handle 回调
     * @param {number} delay 延迟毫秒
     * @returns {string} 监听ID
     */
    setTimeout(handle, delay) {
        let key = `once-${EventBus.uuid()}`
        this.events[key] = { handle: handle, clickTimer: Date.now() + delay }
        return key
    }
    /** 移除监听 @param {string?} key 监听ID */
    remove(key) { if (key && key in this.events) delete this.events[key] }
    /** 停止Tick监听并清空所有事件 */
    stop() { if (this.tick) JsMacros.off(this.tick), this.tick = null; this.events = {} }
}
/** Draw2D拓展：支持裁剪画布+渲染提示框
 * @typedef {{x:int,y:int,width:int,height:int}} Region 显示区域
 * @typedef {net.minecraft.client.gui.DrawContext} DrawContext
 */
class Draw2DUtils {
    /** @type {net.minecraft.client.gui.Font} */
    static Font = new DeobfRef(Client.getMinecraft())
        .get('font', 'field_1772', 'textRenderer', 'f_91114_', 'f_91062_')
    /** @type {JavaClass<Draw2D>} */
    static Draw2D = Reflection.getClass(
        'xyz.wagyourtail.jsmacros.client.api.classes.render.Draw2D',
        'com.jsmacrosce.jsmacros.client.api.classes.render.Draw2D')
    /** @type {DeobfRef<DrawContext>} */
    static DrawContext = DeobfRef.class(
        'net.minecraft.client.gui.GuiGraphics', 'net.minecraft.class_332',
        'net.minecraft.client.gui.DrawContext', 'net.minecraft.src.C_279497_')
    /**
     * 创建限制显示范围画布
     * @param {Region} region 显示区域
     * @param {(drawContext:DrawContext) => void} [onrender] 每帧渲染回调
     * @returns {Draw2D} 裁剪后的 Draw2D
     */
    static createDraw2D(region, onrender) {
        let builder = Reflection.createClassProxyBuilder(this.Draw2D)
        let on = this.DrawContext.methodName('enableScissor', 'method_44379', 'm_280588_')
        let off = this.DrawContext.methodName('disableScissor', 'method_44380', 'm_280618_')
        if (on && off) {
            builder.addMethod('render', JavaWrapper.methodToJava((proxyRef, args) => {
                let dcref = new DeobfRef(args[0])
                dcref.call(['flush', 'method_51452', 'draw', 'm_280262_'])
                let { x, y, width, height } = region
                dcref.invoke(on, x | 0, y | 0, (x + width) | 0, (y + height) | 0)
                let result = proxyRef.parent(args)
                dcref.invoke(off)
                try { onrender && onrender(...args) } catch { }
                return result
            }))
            let proxy = builder.buildInstance([])
            proxy.widthSupplier = () => region.width
            proxy.heightSupplier = () => region.height
            return proxy
        }
        return Hud.createDraw2D()
    }
    /**
     * 绘制气泡提示框
     * @param {DrawContext} graphics 画板
     * @param {JavaArray<Component>} components 格式化文本列表
     * @param {int} x 坐标
     * @param {int} y 坐标
     * @param {number} scale
     */
    static renderToolTip(graphics, components, x, y, scale) {
        if (graphics) {
            let ox = Math.round(x ?? Hud.getMouseX()), oy = Math.round(y ?? Hud.getMouseY()), oscale = scale ?? 1
            let method = [
                'setComponentTooltipForNextFrame', 'renderComponentTooltip',
                'method_51434', 'drawTooltip', 'm_403688_', 'm_280666_']
            let getPositionMatrix = DeobfRef.methodName(DeobfRef.className(
                'com.mojang.blaze3d.vertex.PoseStack$Pose', 'net.minecraft.class_4587$class_4665',
                'net.minecraft.client.util.math.MatrixStack$Entry', 'net.minecraft.src.C_3181_$C_3183_'
            ), 'pose', 'method_23761', 'getPositionMatrix', 'm_252922_')

            let graph = new DeobfRef(graphics)
            let stack = new DeobfRef(graph.call(['pose', 'method_51448', 'getMatrices', 'm_280168_']))
            stack.call(['pushPose', 'method_22903', 'push', 'm_85836_'])
            let last = stack.call(['last', 'method_23760', 'peek', 'm_85850_'])
            new DeobfRef(last).invoke(getPositionMatrix).identity()
            stack.call(['scale', 'method_22905', 'm_85841_'], scale ?? 1, scale ?? 1, 1)
            try {
                graph.call(method, this.Font, components, ox, oy)
                graph.call(['renderDeferredElements', 'method_73199', 'drawDeferredElements', 'm_280637_'])
            } catch {
                graph.call(method, this.Font, components, ox, oy,
                    Client.getRegistryManager().getItemStack('minecraft:air').getRaw())
            }
            stack.call(['popPose', 'method_22909', 'pop', 'm_85849_'])
        }
    }

    /**
     * @param {Region} region 区域
     * @param {(self:Draw2DUtils,drawContext:DrawContext) => void} onrender 渲染事件
     */
    constructor(region, onrender) {
        /** @type {Region} 区域 */
        this.region = region
        /** @type {(self:Draw2DUtils,drawContext:DrawContext) => void} 渲染事件 */
        this.onrender = onrender
        /** @type {Draw2D} */
        this.target = Draw2DUtils.createDraw2D(this.region, (ctx) => this.render(ctx))
        /** @type {{x:number,y:number,scale:number,tips:string[]}[]} 提示框内容 */
        this.tooltips = []
        /** @type {null|((self:Draw2DUtils) => {x:number,y:number,scale:number,tips:string[]}[])} */
        this.dynamicTooltips = null

    }
    /** 气泡提示框内容组件
     * @param {string[]} tooltips
     * @returns {JavaArray<Component>}
     */
    asComponents(tooltips) {
        let arr = JavaUtils.createArrayList()
        for (let v of tooltips)
            arr.add(Chat.createTextHelperFromString(v).getRaw())
        return arr
    }
    /** @param {DrawContext} drawContext */
    render(drawContext) {
        this.onrender && this.onrender(this, drawContext)
        if (this.dynamicTooltips)
            this.tooltips = this.dynamicTooltips(this)
        if (this.tooltips.length > 0) {
            for (let i of this.tooltips) {
                if (i.tips.length == 0) continue
                let x = i.x ?? Hud.getMouseX(), y = i.y ?? Hud.getMouseY()
                let components = this.asComponents(i.tips)
                let scale = i.scale ?? 1
                Draw2DUtils.renderToolTip(drawContext, components, x / scale, y / scale, scale)
            }
        }
    }
    /** @param {string[]|(self:Draw2DUtils) => string[]} v */
    setTooltip(v) { typeof v == 'function' ? this.dynamicTooltips = v : this.tooltips = v }
    /** 清除提示框 */
    removeTooltip() { this.tooltips = []; this.dynamicTooltips = null }
}

const utils = {
    /** @returns {ClientLevel} 世界level */
    level() { return World.getRaw() },
    /** @returns {string} 国际化翻译 */
    transkey(key) { return Chat.createTextHelperFromTranslationKey(key).getString().trim() },
    radarCache: new Map(),
    /** @return {mcjty.lostradar.data.MapPalette$PaletteEntry} */
    getRadarData(x, z, level) {
        let key = `${World.getWorldIdentifier()}|${World.getDimension()}|${x},${z}`
        if (this.radarCache.has(key))
            return this.radarCache.get(key)
        let data = ClientMapData.getPaletteEntry(level ?? this.level(), new ChunkPos(x, z))
        if (data)
            this.radarCache.set(key, data)
        return data
    },
    /**
     * 获取包含 (cx,cz) 的单栋大型建筑全部区块 key；普通建筑返回自身
     * @param {number} cx @param {number} cz
     * @param {mcjty.lostradar.data.MapPalette$PaletteEntry} entry
     * @returns {string[]}
     */
    buildingChunks(cx, cz, entry) {
        if (!entry.name().startsWith('multi_'))
            return [`${cx},${cz}`]
        const b = this.rectBounds(cx, cz, entry)
        if (!b) return [`${cx},${cz}`]
        const list = []
        for (let x = b.minCX; x <= b.maxCX; x++)
            for (let z = b.minCZ; z <= b.maxCZ; z++)
                list.push(`${x},${z}`)
        return list
    },
    rectCache: {},
    toBounds(r) {
        const blockMinX = r.minCX << 4, blockMinZ = r.minCZ << 4
        const blockMaxX = (r.maxCX + 1) << 4, blockMaxZ = (r.maxCZ + 1) << 4
        return {
            minCX: r.minCX, minCZ: r.minCZ, maxCX: r.maxCX, maxCZ: r.maxCZ,
            centerX: (blockMinX + blockMaxX) / 2,
            centerZ: (blockMinZ + blockMaxZ) / 2,
            width: blockMaxX - blockMinX,
            height: blockMaxZ - blockMinZ,
        }
    },
    /**
     * 大型建筑矩形包围盒
     * @param {number} cx @param {number} cz @param {any} entry
     * @returns {{
     *  minCX:number,minCZ:number,maxCX:number,maxCZ:number,
     *  centerX:number,centerZ:number,width:number,height:number
     * }|null}
     */
    rectBounds(cx, cz, entry) {
        let dim = World.getWorldIdentifier() + '|' + World.getDimension()
        let name = entry.name()
        let level = utils.level()
        let area = entry.buildings().size()
        let toKey = (pos) => `${dim}|${name}|${pos}`
        // 簇签名：排序后的区块 key（顺序无关）
        let sig = toKey(`${cx},${cz}`)
        if (sig in this.rectCache)
            return this.toBounds(this.rectCache[sig])
        const same = (x, z) => {
            let e = this.getRadarData(x, z, level)
            return e && e.name() === name
        }
        if (!same(cx, cz)) return null

        // BFS 扫簇（必须先做，才能算签名）
        let visited = new Set([`${cx},${cz}`])
        let queue = [[cx, cz]]
        while (queue.length) {
            let [x, z] = queue.shift()
            for (let [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
                let nx = x + dx, nz = z + dz, nk = `${nx},${nz}`
                if (visited.has(nk) || !same(nx, nz)) continue
                visited.add(nk); queue.push([nx, nz])
            }
        }

        // 切分（只做一次）
        let total = visited.size
        let N = total / area
        if (total % area != 0) return
        let cells = Array.from(visited)
            .map(k => k.split(',').map(Number))
            .sort((a, b) => a[0] - b[0] || a[1] - b[1])   // 固定顺序
        let has = (x, z) => visited.has(`${x},${z}`)

        if (N == 1) {
            let xs = cells.map(c => c[0]), zs = cells.map(c => c[1])
            let minX = Math.min(...xs), maxX = Math.max(...xs)
            let minZ = Math.min(...zs), maxZ = Math.max(...zs)
            for (let x = minX; x <= maxX; x++)
                for (let z = minZ; z <= maxZ; z++)
                    if (!has(x, z)) { this.rectCache[sig] = null; return null }
            let bounds = { minCX: minX, minCZ: minZ, maxCX: maxX, maxCZ: maxZ }
            Array.from(visited).forEach(v => this.rectCache[toKey(v)] = bounds)
            return this.toBounds(bounds)
        }

        let pairs = []
        for (let w = 1; w <= area; w++) {
            if (area % w !== 0) continue
            pairs.push([w, area / w])
        }
        pairs.sort((a, b) => b[0] - a[0])

        let occupied = new Set()
        let rects = []
        for (let [w, h] of pairs) {
            rects.length = 0
            occupied.clear()
            let okAll = true
            for (let [x0, z0] of cells) {
                let k0 = `${x0},${z0}`
                if (occupied.has(k0)) continue
                let placed = false
                for (let x1 = x0 - w + 1; x1 <= x0 && !placed; x1++) {
                    for (let z1 = z0 - h + 1; z1 <= z0 && !placed; z1++) {
                        let ok = true
                        for (let x = x1; x < x1 + w && ok; x++)
                            for (let z = z1; z < z1 + h; z++) {
                                let kk = `${x},${z}`
                                if (!has(x, z) || occupied.has(kk)) { ok = false; break }
                            }
                        if (!ok) continue
                        for (let x = x1; x < x1 + w; x++)
                            for (let z = z1; z < z1 + h; z++)
                                occupied.add(`${x},${z}`)
                        rects.push({ minCX: x1, minCZ: z1, maxCX: x1 + w - 1, maxCZ: z1 + h - 1 })
                        placed = true
                    }
                }
                if (!placed) { okAll = false; break }
            }
            if (okAll && rects.length === N) break
        }

        if (rects.length !== N) return null
        for (let r of rects) {
            for (let x = r.minCX; x <= r.maxCX; x++)
                for (let z = r.minCZ; z <= r.maxCZ; z++)
                    this.rectCache[toKey(`${x},${z}`)] = r
        }
        let hit = rects.find(r => cx >= r.minCX && cx <= r.maxCX && cz >= r.minCZ && cz <= r.maxCZ)
        return hit ? this.toBounds(hit) : null
    },
    /**
     * 标记某区块所属建筑簇为已去过
     * @param {number} cx 中心区块 X
     * @param {number} cz 中心区块 Z
     * @param {string} dim 维度
     * @param {boolean} toggle 切换模式（true=已去过则取消，false=只标记）
     * @param {boolean} [actionBar=false] 是否用动作栏输出（自动记录用）
     * @returns {boolean} 是否实际发生了变更
     */
    markChunkAt(cx, cz, dim, toggle, actionBar = false) {
        let entry = this.getRadarData(cx, cz)
        if (!entry || entry.buildings().size() === 0) return false
        let cluster = this.buildingChunks(cx, cz, entry)
        let allVisited = cluster.every(k => visitedStore.getTime(dim, k) != null)
        let targetState = toggle ? !allVisited : true
        let changed = 0
        for (let k of cluster) {
            let has = visitedStore.getTime(dim, k) != null
            if (targetState !== has) { visitedStore.toggle(dim, k); changed++ }
        }
        if (actionBar) {
            if (changed > 0) Chat.actionbar(`添加记录 §a${changed} §7个区块`)
        } else {
            mclog(targetState ? `已标记 §a${cluster.length} §7个区块` : `已取消 §c${cluster.length} §7个区块`)
        }
        return changed > 0
    }
}

/** 进度查询 */
const DCAdvancement = {
    map: {}, manager() { return Player.getPlayer()?.getAdvancementManager() },
    loads() {
        for (let v of this.manager()?.getAdvancementsForIdentifiers()?.keySet() ?? [])
            if (v.startsWith('deceasedcraft:'))
                this.map[v.replace(/\:.*\//, ':')] = v
    },
    isDone(buildid) {
        try {
            Object.keys(this.map).length == 0 && this.loads()
            let id = this.map[`${buildid}`.split('/')[0]]
            return id && this.manager()?.getAdvancementProgress(id)?.isDone()
        } catch {
            return false
        }
    }
}
/** JEI 战利品信息 */
const JEIAPI = {
    $NbtUtils: DeobfRef.class(
        'net.minecraft.nbt.NbtUtils', 'net.minecraft.class_2512',
        'net.minecraft.nbt.NbtHelper', 'net.minecraft.src.C_4943_'),
    recipes: [], mode: null,
    path: 'data/lost_cities_loot.json',
    modes: {
        dcsharp: 'deceasedcraft:lost_cities_loot',
        ali: 'ali:chest_loot'
    },
    isOffline() { return visitedStore.getOffline() },
    toggleOffline(v) { return visitedStore.setOffline(v ?? !this.isOffline()) },
    getJeiRuntime() {
        try {
            return DeobfRef.type('mezz.jei.common.Internal')?.getJeiRuntime()
        } catch {
            return null
        }
    },
    init() {
        if (this.mode) return this
        this.jei = this.getJeiRuntime()
        if (!this.jei) return this
        let types = Object.fromEntries(Array.from(this.jei.getJeiHelpers()
            .getAllRecipeTypes().toArray()).map(v => [`${v.getUid()}`, v]))
        this.recipeManager = this.jei.getRecipeManager()
        this.recipesGui = this.jei.getRecipesGui()
        for (let [k, v] of Object.entries(this.modes)) {
            if (v in types) {
                this.mode = k
                this.typeId = new ResourceLocation(v)
                this.recipeType = types[v]
                break
            }
        }
        if (this.typeId && this.recipeType) {
            this.category = this.recipeManager.getRecipeCategory(this.recipeType)
            this.recipes = this.getRecipes()
        }
        this.save()
        if (this.recipes.length == 0) return
        return this
    },
    show(filter_handle) {
        if (!this.mode || !filter_handle) return
        if (this.recipes.length > 0) {
            let results = this.recipes.filter(v => filter_handle(v))
            if (results.length == 0) return
            Client.runOnMainThread(JavaWrapper.methodToJava(() => {
                this.recipesGui.showRecipes(this.category, results, JavaUtils.createArrayList())
            }), true, 3000)
            return true
        }
        return false
    },
    add(type, recipes) {
        Client.runOnMainThread(JavaWrapper.methodToJava(() => this.recipeManager?.addRecipes(type, recipes)), true, 3000)
    },
    hide(type, recipes) {
        Client.runOnMainThread(JavaWrapper.methodToJava(() => this.recipeManager?.hideRecipes(type, recipes)), true, 3000)
    },
    getRecipes() {
        let typeId = this.typeId, recipeType = this.recipeType
        try {
            const DCSharp = DeobfRef.type('com.bawnorton.dcsharp.DCSharp')?.getCompat()
            const LootIndex = DCSharp?.getLostCitiesCompat()?.orElse(null)?.getLootIndex()
            const LootRecipe = DeobfRef.type('com.bawnorton.dcsharp.client.compat.lostcities.jei.LostCitiesLootRecipe')
            const Drop = DeobfRef.type('com.bawnorton.dcsharp.network.clientbound.ClientboundLostCitiesLootPacket$Drop')
            const Source = DeobfRef.type('com.bawnorton.dcsharp.network.clientbound.ClientboundLostCitiesLootPacket$Source')
            let recipePackets = Reflection.getReflect(LootIndex).get('cached')
            // recipePackets = null // 模拟服务器
            let recipes
            if (recipePackets) {
                recipes = Array.from(recipePackets).map(v => new LootRecipe(v.building(), v.containers(), v.drops()))
            } else {
                recipes = this.load().map(recipe => new LootRecipe(
                    new ResourceLocation(recipe.building), recipe.containers,
                    JavaUtils.createArrayList(recipe.drops.map(drop => {
                        let manager = Client.getRegistryManager()
                        let itemstack = drop.nbt ?
                            manager.getItemStack(drop.itemid, drop.nbt) :
                            manager.getItemStack(drop.itemid)
                        return new Drop(
                            itemstack.getRaw(),
                            drop.chance,
                            drop.averageCount,
                            JavaUtils.createArrayList(drop.sources.map(source =>
                                new Source(new ResourceLocation(source.block), source.chance)
                            ))
                        )
                    })))
                )
            }
            let registerMap = new Set(), hide = [], add = []
            this.getRegisteredRecipes(recipeType).forEach(v => {
                let building = `${v.building()}`
                if (registerMap.has(building))
                    hide.push(v)
                else
                    registerMap.add(building)
            })
            recipes.forEach(v => {
                let building = `${v.building()}`
                if (!registerMap.has(building)) {
                    add.push(v)
                    registerMap.add(building)
                }
            })
            this.hide(recipeType, JavaUtils.createArrayList(hide))
            this.add(recipeType, JavaUtils.createArrayList(add))
            return recipes
        } catch (e) {
            return this.getRegisteredRecipes(recipeType)
        }
    },
    getRegisteredRecipes(recipeType) {
        return Array.from(this.recipeManager.createRecipeLookup(recipeType).get().toList())
    },
    load() { return FS.exists(this.path) ? JSON.parse(FS.open(this.path).read()) : [] },
    save() {
        if (FS.exists(this.path)) return
        let results = []
        if (this.mode == 'dcsharp') {
            results = Array.from(this.recipes).map(recipe => {
                let drops = Array.from(recipe.drops())
                return {
                    building: `${recipe.building()}`,
                    containers: recipe.containers(),
                    drops: drops.map(drop => {
                        /** @type {ItemStackHelper} */
                        let itemstack = new ItemStackHelper(drop.item())
                        let map = {
                            itemid: itemstack.getItemId(),
                            chance: drop.chance(),
                            averageCount: drop.averageCount(),
                            sources: Array.from(drop.sources()).map(source => {
                                return { block: `${source.block()}`, chance: source.chance() }
                            }),
                        }
                        if (itemstack.getNBT())
                            map.nbt = this.$NbtUtils.call(['structureToSnbt', 'method_32271',
                                'toNbtProviderString', 'm_178063_'], itemstack.getNBT().getRaw())
                        return map
                    })
                }
            })
        } else {
            // 直接从战利品注册表读取
            results = LostCitiesLootIndex.build() ?? []
        }

        if (Object.keys(results).length > 0) {
            let dir = this.path.substring(0, this.path.lastIndexOf('/'))
            if (!FS.exists(dir)) FS.makeDir(dir)
            FS.open(this.path).write(JSON.stringify(results, null, 4))
            mclog(`已保存${Object.keys(results).length}条配方到§6${this.path}`)
        }
    },
    priorityKeys: ['artifacts', 'nameless_trinkets', 'legendarysurvivaloverhaul', 'tacz', 'secruitycraft'],
    pretty(callback) {
        /** @type {Record<string,Set<string>>} */
        let map = {}
        let manager = Client.getRegistryManager()
        for (let entry of (this.load() ?? [])) {
            let { building, containers, drops } = entry
            if (callback && callback(entry)) {
                for (let drop of drops) {
                    let item = drop.nbt ? manager.getItemStack(drop.itemid, drop.nbt) : manager.getItemStack(drop.itemid)
                    let name = item.getName().getString()
                    let enchants = Array.from(item.getEnchantments())
                    if (enchants.length > 0)
                        name += `[${enchants.map(v => v.getLevelName(v.getLevel())).join(', ')}]`
                    let [namespace, path] = drop.itemid.split(':')
                    map[namespace] ??= []
                    let chance = (drop.chance * 100).toFixed(2).replace(/[\.0]+$/, '') + '%'
                    let count = drop.averageCount?.toFixed(2).replace(/[\.0]+$/, '')
                    map[namespace].push(`    §8- §f${name}§f: ${count} (${chance})`)
                    drop.sources?.map(v => {
                        let blockName = manager.getBlock(v.block).getName().getString()
                        let blockChance = `${(v.chance * 100).toFixed(2).replace(/[\.0]+$/, '')}%`
                        map[namespace].push(`        §8- §7${blockName}: ${blockChance}`)
                    })
                }
            }
        }

        return Object.entries(map).sort((a, b) => {
            let keyA = a[0], keyB = b[0]
            let idxA = this.priorityKeys.indexOf(keyA)
            let idxB = this.priorityKeys.indexOf(keyB)
            let isPriorityA = idxA !== -1
            let isPriorityB = idxB !== -1

            // 1. A优先，B不优先 -> A排前面
            if (isPriorityA && !isPriorityB) return -1
            // 2. B优先，A不优先 -> B排前面
            if (!isPriorityA && isPriorityB) return 1
            // 3. 都是优先 -> 按照 priorityKeys 中定义的先后顺序（索引小的排前面）
            if (isPriorityA && isPriorityB) return idxA - idxB
            // 4. 都不是优先 -> 按字母序排
            return keyA.localeCompare(keyB)
        }).map(([k, v]) => [`§7[§6${k}§7]`, ...v]).flat()
    }
}

const LostCitiesLootIndex = {
    $CustomRegistries: DeobfRef.type('mcjty.lostcities.setup.CustomRegistries'),
    $DataTools: DeobfRef.type('mcjty.lostcities.worldgen.lost.regassets.data.DataTools'),
    $ResourceLocation: DeobfRef.type('net.minecraft.resources.ResourceLocation'),
    statCache: {},
    level() {
        try {
            let mc = Client.getMinecraft(), dim = World.getDimension()
            let server = mc.m_91092_()
            for (let i of server.m_129784_())
                if (`${i.m_135782_()}` == dim) return server.m_129880_(i)
        } catch {
            return null
        }
    },
    getRegistry(level, key) { return level?.m_9598_()?.m_175515_(key) },
    getLootData(level) { return level.m_7654_().m_177941_() },
    build() {
        let level = this.level()
        if (!level) return null
        let conditions = this.getRegistry(level, this.$CustomRegistries.CONDITIONS_REGISTRY_KEY)
        let placements = this.lootPlacements(level)
        let resources = this.getLootData(level)
        this.statCache = {}
        let byBuilding = {}
        for (let [building, containerMap] of Object.entries(placements)) {
            let stats = byBuilding[building] ??= {
                outcomes: {},
                sources: {},
                blocks: {},
                containers: 0
            }
            for (let [key, occurrences] of Object.entries(containerMap)) {
                let [blockStr, lootEntry] = key.split('|')
                let condition = conditions.m_7745_(this.$DataTools.fromName(lootEntry))
                if (!condition) continue
                stats.containers += occurrences
                stats.blocks[blockStr] = (stats.blocks[blockStr] ?? 0) + occurrences

                let condOutcomes = this.conditionOutcomes(condition, resources)
                for (let [itemKey, outcome] of Object.entries(condOutcomes)) {
                    let newChance = 1 - Math.pow(1 - outcome.chance, occurrences)
                    let newExpected = outcome.count * occurrences
                    let prev = stats.outcomes[itemKey]
                    if (prev) {
                        stats.outcomes[itemKey] = {
                            chance: 1.0 - (1.0 - prev.chance) * (1.0 - newChance),
                            count: prev.count + newExpected
                        }
                    } else {
                        stats.outcomes[itemKey] = { chance: newChance, count: newExpected }
                    }
                    let srcMap = stats.sources[itemKey] ??= {}
                    srcMap[blockStr] = (srcMap[blockStr] ?? 0) + outcome.chance * occurrences
                }
            }
        }
        let result = []
        for (let building of Object.keys(byBuilding).sort()) {
            let stats = byBuilding[building]
            let dropEntries = Object.entries(stats.outcomes)
                .filter(([, o]) => o.chance > 0.0)
                .sort((a, b) => {
                    if (b[1].chance !== a[1].chance) return b[1].chance - a[1].chance
                    let ia = this.parseItemKey(a[0]).item, ib = this.parseItemKey(b[0]).item
                    if (ia !== ib) return ia.localeCompare(ib)
                    return this.parseItemKey(a[0]).tag.localeCompare(this.parseItemKey(b[0]).tag)
                })

            let drops = dropEntries.map(([itemKey, o]) => {
                let { item, tag } = this.parseItemKey(itemKey)
                let srcMap = stats.sources[itemKey] || {}
                let sources = Object.entries(srcMap)
                    .map(([block, sum]) => ({
                        block,
                        chance: sum / (stats.blocks[block] || 1)
                    }))
                    .sort((a, b) => b.chance !== a.chance ? b.chance - a.chance : a.block.localeCompare(b.block))
                let drop = {
                    itemid: item, chance: o.chance,
                    averageCount: o.count / o.chance,
                    sources
                }
                if (tag) drop.nbt = tag
                return drop
            })
            if (drops.length > 0)
                result.push({
                    building,
                    containers: Math.round(stats.containers),
                    drops
                })
        }
        return result
    },
    parseItemKey(itemKey) {
        let idx = itemKey.indexOf('|')
        if (idx < 0)
            return { item: itemKey }
        return {
            item: itemKey.substring(0, idx),
            tag: itemKey.substring(idx + 1)
        }
    },
    conditionOutcomes(condition, resources) {
        let totalFactor = 0
        let result = {}
        for (let part of condition.getValues()) {
            let factor = part.getFactor()
            if (factor <= 0) continue
            let tableRl = `${part.getValue()}`
            if (tableRl.length == 0) continue
            totalFactor += factor

            let tableOutcomes = this.lootTable(tableRl, resources)
            for (let [itemKey, o] of Object.entries(tableOutcomes)) {
                let add = { chance: o.chance * factor, count: o.count * factor }
                let prev = result[itemKey]
                if (prev) {
                    result[itemKey] = {
                        chance: prev.chance + add.chance,
                        count: prev.count + add.count
                    }
                } else {
                    result[itemKey] = add
                }
            }
        }
        if (totalFactor == 0) return {}
        let averaged = {}
        for (let [itemKey, o] of Object.entries(result))
            averaged[itemKey] = {
                chance: o.chance / totalFactor,
                count: o.count / totalFactor
            }

        return averaged
    },
    readAll(reader) {
        let sb = ''
        let br = new java.io.BufferedReader(reader)
        let line
        while ((line = br.readLine()) !== null)
            sb += `${line}\n`
        br.close()
        return sb
    },
    lootTable(id, resources) {
        if (id in this.statCache)
            return this.statCache[id]
        let rl = this.$DataTools.fromName(id.replace(':', ':loot_tables/') + '.json')
        let opt = resources.m_213713_(rl).orElse(null)
        if (!opt) return {}
        let root = JSON.parse(this.readAll(opt.m_215508_()))
        let pools = root.pools ?? []
        let result = {}
        for (let pool of pools) {
            if (typeof pool === 'object' && pool != null) {
                let poolOutcomes = this.readPool(pool, resources)
                for (let [itemKey, o] of Object.entries(poolOutcomes)) {

                    let prev = result[itemKey]
                    if (prev) {
                        result[itemKey] = {
                            chance: 1 - (1 - prev.chance) * (1 - o.chance),
                            count: prev.count + o.count
                        }
                    } else {
                        result[itemKey] = { chance: o.chance, count: o.count }
                    }
                }
            }
        }
        this.statCache[id] = result
        return result
    },
    readPool(pool, resources) {
        let entries = pool.entries || []
        let totalWeight = 0
        for (let e of entries)
            if (typeof e == 'object' && e != null)
                totalWeight += e.weight
        if (totalWeight <= 0) return {}

        let perRoll = {}
        for (let entry of entries) {
            if (typeof entry !== 'object' || entry == null) continue
            let chance = 1
            entry.conditions?.forEach(v => {
                if (v.condition == 'minecraft:random_chance')
                    chance *= v.chance
            })
            let selected = entry.weight / totalWeight * chance
            if (selected <= 0) continue
            if (entry.type === 'minecraft:item') {
                if (Client.getRegistryManager().getItem(entry.name)) {
                    let nbt = []
                    let count = 1
                    entry.functions?.forEach(v => {
                        if (v.function == 'minecraft:set_count') {
                            let amount = typeof v.count == 'number' ? v.count : (v.count.min + v.count.max) / 2
                            count = v.add ? count + amount : amount
                        } else if (v.function == 'minecraft:set_nbt') {
                            nbt.push(v.tag)
                        }
                    })
                    let add = { chance: selected, count: selected * count }
                    let itemKey = nbt.length > 0 ? `${entry.name}|${nbt.join(',')}` : entry.name
                    let prev = perRoll[itemKey]
                    if (prev)
                        perRoll[itemKey] = {
                            chance: prev.chance + add.chance,
                            count: prev.count + add.count
                        }
                    else perRoll[itemKey] = add
                }
            }
        }

        let result = {}, min = pool.rolls.min, max = pool.rolls.max
        for (let [itemKey, o] of Object.entries(perRoll)) {
            let miss = 0
            for (let rolls = min; rolls <= max; rolls++)
                miss += Math.pow(1 - o.chance, rolls)
            let chance = 1 - miss / (max - min + 1)
            let expected = (min + max) / 2 * o.count
            result[itemKey] = { chance, count: expected }
        }
        return result
    },
    lootPlacements(level) {
        if (level) {
            let buildings = this.getRegistry(level, this.$CustomRegistries.BUILDING_REGISTRY_KEY)
            let parts = this.getRegistry(level, this.$CustomRegistries.PART_REGISTRY_KEY)
            let palettes = this.getRegistry(level, this.$CustomRegistries.PALETTE_REGISTRY_KEY)
            const getFamily = (id) => {
                let [namespace, path] = id.split(':')
                path = path.split('/').pop().replace(/_(90|180|270)$/, '')
                if (path.startsWith('multi_'))
                    path = path.replace(/_\d+$/, '')
                return `${namespace}:${path}`
            }
            const groupKey = ref => JSON.stringify([
                ref.getTop(), ref.getGround(), ref.getCellar(), ref.getFloor(), ref.getRange()])
            const rangeLength = (range, minFloors, maxFloors) => {
                if (range == null) return 1
                const bounds = `${range}`.split(',')
                if (bounds.length !== 2) return 1
                const first = parseInt(bounds[0].trim(), 10)
                const lastRaw = parseInt(bounds[1].trim(), 10)
                if (isNaN(first) || isNaN(lastRaw)) return 1
                let last = lastRaw
                let f = first
                if (f >= 0 && minFloors >= 0 && maxFloors >= 0) {
                    last = Math.min(last, maxFloors)
                    f = Math.max(f, minFloors)
                }
                return Math.max(0, last - f + 1)
            }
            const countParts = (building, references, parts, palettes, family) => {
                if (!references) return
                let alternatives = new Map()
                for (let ref of references) {
                    let k = groupKey(ref)
                    alternatives.set(k, (alternatives.get(k) ?? 0) + 1)
                }
                for (let ref of references) {
                    let part = parts.m_7745_(this.$DataTools.fromName(ref.getPart()))
                    if (!part) continue
                    let palette = part.getLocalPalette()
                    if (palette == null && part.getRefPaletteName() != null)
                        palette = palettes.m_7745_(this.$DataTools.fromName(part.getRefPaletteName()))
                    if (!palette) continue
                    let byCharacter = {}
                    for (let entry of palette.getPaletteEntries()) {
                        if (entry.getLoot() != null && entry.getBlock() != null && entry.getChr().length == 1) {
                            let blockName = entry.getBlock().split('[')[0]
                            if (blockName != null)
                                byCharacter[entry.getChr()] = `${blockName}|${entry.getLoot()}`
                        }
                    }
                    if (Object.keys(byCharacter).length > 0) {
                        let repetitions = rangeLength(ref.getRange(), building.getMinFloors(), building.getMaxFloors())
                        if (repetitions != 0) {
                            let weight = repetitions / alternatives.get(groupKey(ref))
                            for (let slice of part.getSlices()) {
                                for (let s of slice) {
                                    let container = byCharacter[s]
                                    if (container) {
                                        result[family][container] = (result[family][container] ?? 0) + weight
                                    }
                                }
                            }
                        }
                    }
                }
            }
            let result = {}
            let ids = new Set(Array.from(buildings.m_6566_()).map(v => `${v}`))
            for (let id of ids) {
                if (!/_(90|180|270)$/.test(`${id}`) || !ids.has(`${id}`.replace(/_(90|180|270)$/, ''))) {
                    let building = buildings.m_7745_(this.$DataTools.fromName(id))
                    if (building) {
                        let family = getFamily(id)
                        result[family] ??= {}
                        countParts(building, building.getParts(), parts, palettes, family)
                        countParts(building, building.getParts2(), parts, palettes, family)
                    }
                }
            }
            return result
        }
    }
}

const LootrPanel = {
    title: null, list: [], page: 1, step: 26,
    reset() { this.title = null, this.list = [], this.page = 1 },
    total() { return Math.ceil(this.list.length / this.step) },
    prevpage() { this.page = Math.max(1, this.page - 1) },
    nextpage() { this.page = Math.min(this.total(), this.page + 1) },
    current() {
        let total = this.total()
        let res
        if (total > 1) {
            let start = (this.page - 1) * this.step
            res = this.list.slice(start, start + this.step)
            res.push(` §8← §7[A] 第 ${this.page} 页 / 共 ${total} 页 [D] →§8 `)
        } else res = [...this.list]
        res.unshift(this.title)
        return res
    }
}

/** 已去过区块存储（兼持久化开关，写同一文件） */
class VisitedStore {
    /**
     * @param {string|string[]|() => string|string[]} readPaths 读取路径（按优先级）
     * @param {string|() => string} [writePath] 写入路径；不传则用读取路径第一个
     */
    constructor(readPaths, writePath) {
        /** @type {string|string[]|() => string|string[]} */ this._readPaths = readPaths
        /** @type {string|() => string|undefined} */ this._writePath = writePath
        /** @type {Object<string, any>?} 顶层：维度 → { 区块key: 时间戳 }，外加 __prefs 开关区 */
        this.cache = null
        /** @type {string} */
        this.latest_path = null
    }
    /** @returns {string[]} 读取路径列表（按优先级） */
    get readPaths() {
        let v = typeof this._readPaths == 'function' ? this._readPaths() : this._readPaths
        return Array.isArray(v) ? v : [v]
    }
    /** @returns {string} 写入路径 */
    get path() {
        let p = this._writePath ?? this._readPaths
        return typeof p == 'function' ? p() : (Array.isArray(p) ? p[0] : p)
    }
    /** 从本地文件加载 @returns {Object<string, Object<string, number>>} */
    load() {
        let path = this.path
        if (this.cache && path == this.latest_path) return this.cache
        this.cache = {}
        for (let p of this.readPaths) {
            if (FS.exists(p)) {
                let raw = FS.open(p).read()
                if (raw && raw.length > 0) {
                    this.cache = JSON.parse(raw)
                    if (p !== path && Object.keys(this.cache).length > 0) {
                        mclog(`迁移记录 §a${p} §7→ §a${path}`)
                        this.save()
                    }
                    this.latest_path = path
                    break
                }
            }
        }
        return this.cache
    }
    /** 保存到本地文件 */
    save() {
        if (!this.cache) return
        try {
            let dir = this.path.substring(0, this.path.lastIndexOf('/'))
            if (!FS.exists(dir)) FS.makeDir(dir)
            FS.open(this.path).write(JSON.stringify(this.cache))
        } catch (e) {
            mclog(`§c[雷达] 保存已去过记录失败: ${e} ${this.path}`)
        }
    }
    /**
     * 获取某维度某区块的记录时间戳
     * @param {string} dim
     * @param {string} chunkKey "cx,cz"
     * @returns {number?}
     */
    getTime(dim, chunkKey) { return this.load()[dim]?.[chunkKey] ?? null }
    /**
     * 切换某维度某区块的已去过状态
     * @param {string} dim
     * @param {string} chunkKey
     * @returns {boolean} 切换后的状态
     */
    toggle(dim, chunkKey) {
        const cache = this.load()
        if (!cache[dim]) cache[dim] = {}
        let now
        if (cache[dim][chunkKey] !== undefined) {
            delete cache[dim][chunkKey]
            now = false
        } else {
            cache[dim][chunkKey] = Date.now()
            now = true
        }
        this.save()
        return now
    }
    /** 开关区（顶层 __prefs） @returns {Object<string, any>} */
    prefs() {
        const cache = this.load()
        if (!cache.__prefs || typeof cache.__prefs !== 'object') cache.__prefs = {}
        return cache.__prefs
    }
    /**
     * 读取开关
     * @param {string} key
     * @param {*} def 默认值
     * @returns {*}
     */
    getPref(key, def) {
        const v = this.prefs()[key]
        return v === undefined ? def : v
    }
    /**
     * 写入开关（值未变则不落盘）
     * @param {string} key
     * @param {*} v
     * @returns {*} 写入后的值
     */
    setPref(key, v) {
        const p = this.prefs()
        if (p[key] === v) return v
        p[key] = v
        this.save()
        return v
    }
    /** 标记高亮开关（默认开） @returns {boolean} */
    getHighlight() { return !!this.getPref('highlight', true) }
    setHighlight(v) { return !!this.setPref('highlight', !!v) }
    /** 建筑图标开关（默认开） @returns {boolean} */
    getIconSwitch() { return !!this.getPref('icon', true) }
    setIconSwitch(v) { return !!this.setPref('icon', !!v) }
    /** 建筑区域开关（默认关） @returns {boolean} */
    getLevelSwitch() { return !!this.getPref('level', false) }
    setLevelSwitch(v) { return !!this.setPref('level', !!v) }
    /** 战利品展示模式（true=侧边栏，false=JEI；默认 JEI） @returns {boolean} */
    getOffline() { return !!this.getPref('offlineLoot', false) }
    setOffline(v) { return !!this.setPref('offlineLoot', !!v) }
}

/** 标记状态（附带纹理初始化） */
const MarkerState = {
    /** @typedef {{color:number, texture:CustomImage?, largeTexture:CustomImage?}} MarkerStateDef 标记状态定义 */
    UNREGISTERED_UNVISITED: { label: '未注册未去过', color: 0xFF4444, texture: null, largeTexture: null },
    UNREGISTERED_VISITED: { label: '已注册已去过', color: 0xFF8844, texture: null, largeTexture: null },
    REGISTERED_UNVISITED: { label: '已注册未去过', color: 0xFFFF44, texture: null, largeTexture: null },
    REGISTERED_VISITED: { label: '已注册已去过', color: 0x44FF44, texture: null, largeTexture: null },
    /** 预创建所有标记纹理（区分大小建筑） */
    init() {
        for (const [name, state] of Object.entries(this)) {
            if (typeof state !== 'object' || !('color' in state)) continue
            // 小建筑
            state.texture = Hud.createTexture(16, 16, `lostradar_marker_${name}`)
                .setGraphicsColor(0x000000).fillRect(0, 0, 16, 16)
                .setGraphicsColor(state.color)
                .drawRoundRect(-1, -1, 17, 17, 8, 8)
                .drawRoundRect(1, 1, 13, 13, 16, 16)
                .update()
            // 大建筑
            state.largeTexture = Hud.createTexture(16, 16, `lostradar_marker_large_${name}`)
                .setGraphicsColor(0x000000).fillRect(0, 0, 15, 15)
                .setGraphicsColor(state.color)
                .drawRoundRect(0, 0, 15, 15, 16, 16)
                .drawRect(0, 0, 15, 15)
                .update()
        }
    },
    /**
     * 读取配置文件
     * @param {string} biomeId 群系
     * @returns {string} 标签
     */
    getBiomelargeImageKey(biomeId) {
        let path = file.getParent().replace(/config\\jsMacros.+/, 'config\\craftpresence.json')
        if (!FS.exists(path)) return null
        let data = JSON.parse(FS.open(path).read())
        let biomeData = data?.biomeSettings?.biomeData
        return biomeData[`${biomeId}`.split(':')[1]]?.data?.largeImageKey
    }
}

/** 雷达标记：管理光标周边区块的注册状态渲染 */
class RadarMarker {
    static ClientUtils = DeobfRef.type('xaero.hud.minimap.config.util.MinimapConfigClientUtils')
    static Settings = DeobfRef.type('xaero.minimap.XaeroMinimap')?.instance?.getSettings()
    static Minimap = Java.type('xaero.hud.minimap.BuiltInHudModules').MINIMAP
    /**
     * @param {XaeroOverlayManager} overlay 渲染层管理器
     * @param {VisitedStore} store 已去过存储
     */
    constructor(overlay, store) {
        /** @type {XaeroOverlayManager} */ this.overlay = overlay
        /** @type {Map<string, object>} */ this.elements = new Map()
        /** @type {VisitedStore} */ this.store = store
        /** @type {string?} */ this.lastSyncKey = null
        /** @type {Draw2D} */ this.d2d = Hud.createDraw2D()
        /** @type {boolean} 渲染开关 */
        this.enabled = store.getHighlight()
        /** @type {boolean} 图标开关 */
        this.iconEnabled = store.getIconSwitch()
        /** @type {boolean} 图标开关 */
        this.levelEnabled = store.getLevelSwitch()
        /** @type {string} render方法名 */
        this.render = DeobfRef.methodName(ModImport.Renderable, 'render', 'method_25394', 'm_88315_')
        /** @type {number} 最后重建时间 */
        this.lastRebuild = 0
    }
    /** 清空所有标记 */
    clear() { this.overlay.clear(); this.elements.clear(); this.lastSyncKey = null }
    /** 切换开关 */
    toggle(v) {
        this.enabled = v ?? !this.enabled
        this.store.setHighlight(this.enabled)
        if (!this.enabled) this.clear()
        return this.enabled
    }
    /** 切换图标开关 */
    toggleIcon(v) {
        this.iconEnabled = v ?? !this.iconEnabled
        this.store.setIconSwitch(this.iconEnabled)
        return this.iconEnabled
    }
    /** 切换区域开关 */
    toggleLevel(v) {
        this.levelEnabled = v ?? !this.levelEnabled
        this.store.setLevelSwitch(this.levelEnabled)
        return this.levelEnabled
    }
    /**
     * 判断某区块的标记状态
     * @param {mcjty.lostradar.data.MapPalette$PaletteEntry} entry
     * @param {number} cx
     * @param {number} cz
     * @param {string} dim
     * @returns {{
     * state:MarkerStateDef, isLarge:boolean, level:number, temp: number, style:string, name:string,
     * bounds:{minCX:number,minCZ:number,maxCX:number,maxCZ:number,
     *  centerX:number,centerZ:number,width:number,height:number}?
     * }?}
     */
    stateOf(entry, cx, cz, dim) {
        let buildings = Array.from(entry.buildings())
        if (buildings.length === 0) return null
        let registered = DCAdvancement.isDone(buildings[0])
        let visited = this.store.getTime(dim, `${cx},${cz}`) != null
        // 获取区域级别
        let iconKey = `${entry.iconU()}_${entry.iconV()}`
        let regionInfo = RadarTooltip.ICON_MAP[iconKey]
        let state = registered
            ? visited ? MarkerState.REGISTERED_VISITED : MarkerState.REGISTERED_UNVISITED
            : visited ? MarkerState.UNREGISTERED_VISITED : MarkerState.UNREGISTERED_UNVISITED
        let isLarge = entry.name().startsWith('multi_')
        let bounds = isLarge ? utils.rectBounds(cx, cz, entry) : null
        return {
            state, isLarge, bounds,
            level: regionInfo ? regionInfo.level : 0,
            temp: regionInfo.temp ?? 0,
            style: regionInfo.id,
            name: entry.name()
        }
    }
    /**
     * @param {boolean} isLarge 是否大型建筑
     * @param {MarkerStateDef} state 已算好的状态（由 rebuild 传入）
     * @param {number} temp 寒热
     * @param {number} level 级别
     * @param {string} style 建筑归属
     * @param {string} name 建筑id
     * @param {{
     *  minCX:number,minCZ:number,maxCX:number,maxCZ:number,
     *  centerX:number,centerZ:number,width:number,height:number
     * }?} bounds 大型建筑簇
     * @returns {Function}
     */
    makeRender(isLarge, state, level, temp, style, name, bounds) {
        const self = this
        return JavaWrapper.methodToJava((args) => {
            try {
                const [graphics, e, info, localX, localY, scale, isWorldMap, hovered] = args
                const RomanNumber = ['', 'I', 'II', 'III', 'IV', 'V']
                const tex = isLarge ? state.largeTexture : state.texture
                if (!tex) return false

                let mapSize = RadarMarker.Minimap.getCurrentSession().getProcessor().getMinimapSize()
                let shape = RadarMarker.Settings.minimapShape
                let isLocked = (RadarMarker.ClientUtils?.getEffectiveNorthLocked(mapSize / 2, 0))
                    || (RadarMarker.Settings?.getLockNorth && RadarMarker.Settings.getLockNorth(mapSize / 2, shape))
                let half = (e.size / 2) * scale
                let deg = isWorldMap ? 0 : isLocked ? 0 : -90 - (Player.getPlayer()?.getYaw() ?? 0)

                // if (bounds) {
                let wScale = bounds ? bounds.width / 16 : 1
                let hScale = bounds ? bounds.height / 16 : 1
                let cScale = Math.min(wScale, hScale)
                let img = self.d2d.imageBuilder().fromCustomImage(tex)
                    .alpha(isWorldMap ? 180 : 150)
                    .pos((localX - half) | 0, (localY - half) | 0)
                    .size(Math.max(2, (half * 2) | 0) * wScale, Math.max(2, (half * 2) | 0) * hScale)
                    .rotation(deg).rotateCenter(true)
                    .build()
                img[self.render](graphics, 0, 0, 0)
                if (this.iconEnabled) {
                    try {
                        let icon = RadarTooltip.Icons[style][name]
                        let path = icon.indexOf('/') >= 0 ? icon : `${style}/${icon}`
                        let building = self.d2d.imageBuilder().identifier(`deceasedcraft:textures/icons/${path}.png`)
                            .imagePos(0, 0).regionSize(64, 64).textureSize(64, 64)
                            .rotation(deg).rotateCenter(true)
                            .size(Math.max(2, (half * 2) | 0) * cScale, Math.max(2, (half * 2) | 0) * cScale)
                            .align(img, 'CenterOnCenter', 'CenterOnCenter').build()
                        building[self.render](graphics, 0, 0, 0)
                    } catch (e) {
                        _dev && FS.open('debug.txt').append(e + '\n')
                    }
                }
                if (level > 0 && this.levelEnabled) {
                    let textColor = [0x0078d4, 0x00b294, 0xd83b01][temp + 1]
                    let text = self.d2d.textBuilder().text(RomanNumber[level])
                        .color(textColor).scale(scale * (isLarge ? 1 : 0.8) * cScale)
                        .align(img, 'CenterOnCenter', 'CenterOnCenter').build()
                    text[self.render](graphics, 0, 0, 0)
                }
            } catch (err) { mclog(`[地图渲染管线] ${err}]`, 12) }
            return true
        })
    }
    /**
     * 同步 element 列表到指定中心区块周边
     * @param {number} ccx 中心区块 X
     * @param {number} ccz 中心区块 Z
     * @param {string} dim
     * @param {boolean} force 强制重建
     * @param {number} radius 重建半径
     */
    rebuild(ccx, ccz, dim, force = false, radius) {
        DCAdvancement.loads()
        let syncKey = `${dim}|${ccx},${ccz}`
        let now = Date.now()
        if (!force && syncKey === this.lastSyncKey && now - this.lastRebuild > 500) return
        this.lastSyncKey = syncKey
        this.lastRebuild = now
        if (!this.enabled) return this.clear()
        if (force)
            this.overlay.clear(), this.elements.clear()
        /** @type {Map<string, {entry:any, isLarge:boolean, state:any, searched:boolean, level:number}>} */
        let want = new Map()
        let clientLevel = utils.level()
        let RADIUS = radius ?? MARKER_RADIUS
        let screen = Hud.getOpenScreen()
        let worldmap = EXCLUDE_UNLOADED_CHUNKS && screen
            && Reflection.getClassName(screen) == 'xaero.map.gui.GuiMap'
            ? new WorldMap(screen) : null
        for (let dx = -RADIUS; dx <= RADIUS; dx++) {
            for (let dz = -RADIUS; dz <= RADIUS; dz++) {
                let cx = ccx + dx, cz = ccz + dz, k = `${cx},${cz}`
                if (worldmap && !worldmap?.getBiomeFromTexture(worldmap.caveLayer, cx << 4, cz << 4)) continue
                let entry = utils.getRadarData(cx, cz, clientLevel)
                if (!entry) continue
                let st = this.stateOf(entry, cx, cz, dim)
                if (!st) continue
                if (NAME_FILTER && !NAME_FILTER.test(entry.name() + '|' + utils.transkey(entry.translatableKey())))
                    continue
                want.set(k, { entry, ...st })
            }
        }
        // 移除不在 want 的
        for (let [k, h] of Array.from(this.elements)) {
            if (!want.has(k)) {
                this.overlay.remove(h)
                this.elements.delete(k)
            }
        }
        // 添加新增的
        for (let [k, { entry, isLarge, state, level, temp, style, name, bounds }] of want) {
            if (this.elements.has(k)) continue
            let [cx, cz] = k.split(',').map(Number)
            if (isLarge) {
                // 大建筑：必须 bounds 有效，且只在左上角画一个标记
                if (!bounds) continue
                if (cx !== bounds.minCX || cz !== bounds.minCZ) continue
            }
            let size = isLarge ? 16 : 14
            let el = this.overlay.add(cx, cz, state.color, size, isLarge,
                this.makeRender(isLarge, state, level, temp, style, name, bounds))
            this.elements.set(k, el)
        }
    }
}

/** tooltip 构建器 */
class RadarTooltip {
    static ICON_MAP = {
        "0_0": {
            level: 1, temp: 0, id: "suburb_residential",
            largeImageKey: 'suburb_residential_frameless',
            name: '§a郊区住宅群§8 | §a🍃§8 | §a🌡温暖'
        },
        "32_0": {
            level: 2, temp: 1, id: "highrise_office",
            largeImageKey: 'highrise_office_frameless',
            name: '§c摩天办公区§8 | §c🔥🔥§8 | §c🌡炎热'
        },
        "64_0": {
            level: 2, temp: -1, id: "highrise_residential",
            largeImageKey: 'highrise_residential_frameless',
            name: '§9摩天住宅区§8 | ❄️❄️§8 | §9🌡寒冷'
        },
        "96_0": {
            level: 3, temp: 1, id: "highrise_hotel",
            largeImageKey: 'highrise_hotel_frameless',
            name: '§c摩天酒店区§8 | §c🔥🔥🔥§8 | §c🌡炽热难耐'
        },
        "128_0": {
            level: 3, temp: -1, id: "retail_district",
            largeImageKey: 'retail_frameless',
            name: '§9零售商业区§8 | §9❄️❄️❄️§8 | §9🌡严寒刺骨'
        },
        "-1_-1": {
            level: 4, temp: 1, id: "wasteland",
            largeImageKey: 'wasteland_0',
            name: '§c荒地§8 | §c☢️☢️☢️☢️§8 | §c🌡辐射警告'
        }
    }
    static Icons = {
        suburb_residential: {
            multi_communitycenter: "community_center",
            building_gasstation: "gas_station",
            multi_policestation: "police_station",
            multi_polyclinic: "polyclinic",
            building_residentiala: "suburb_a",
            building_residentialb: "suburb_b",
            building_residentialc: "suburb_c",
            building_residentiald: "suburb_d",
            multi_residentiale: "suburb_e",
            multi_residentialf: "suburb_f",
            multi_residentialsurvivor: "survivorhouse"
        },
        highrise_office: {
            building_officebank: "bank",
            multi_workshop: "car_workshop",
            multi_courtyardofficetower: "courtyard_office",
            multi_filmworkstower: "filmworks_tower",
            multi_timbertower: "hybrid_timber_tower",
            building_office1a: "office_1a",
            building_office1b: "office_1b",
            building_office2a: "office_2a",
            building_office2b: "office_2b",
            building_office3a: "office_3a",
            building_office3b: "office_3b",
            building_office3c: "office_3c",
            building_office4: "office_4",
            building_office5: "office_5",
            building_policeoffice1: "police_office",
            multi_officethefirst: "the_first"
        },
        highrise_residential: {
            building_apartmentsmalla: "apartment_a",
            building_apartmentsmallb: "apartment_b",
            building_apartmentsmallbbroken: "apartment_bdamaged",
            building_apartmentsmallc: "apartment_c",
            building_apartmentsmallcbroken: "apartment_cdamaged",
            building_apartmentsmalld: "apartment_d",
            building_apartmentsmallabroken: "damaged_apartment_a",
            multi_hospitaldamaged: "damaged_hospital",
            multi_flatapartment: "large_apartment",
            multi_flatmedium: "medium_apartment",
            multi_oasiscondo: "oasis_condominium",
            multi_policeapartment: "police_apartment",
            multi_taigaresidence: "taiga_residence",
            multi_verticalschool: "vertical_school"
        },
        highrise_hotel: {
            multi_casino: "casino",
            multi_gallery: "gallery",
            building_hotela: "hotel_a",
            building_hotelb: "hotel_b",
            building_hotelc: "hotel_c",
            building_hoteld: "hotel_d",
            building_premiumclothstore: "premium_cloth_shop",
            multi_thering: "ring",
            multi_sunkenclub: "sunken_club",
            multi_sunkenmonumentpark: "sunken_park"
        },
        retail_district: {
            multi_cafe: "cafeteria",
            building_clothstore: "cloth_store",
            multi_convenientstore: "convenience_store",
            building_fastfood: "fastfood_restaurant",
            building_flowershop: "flower_store",
            multi_gunstore: "gun_store",
            multi_hospital: "highrise_residential/damaged_hospital",
            building_hardwarestorece: "hardware_storece",
            building_hardwarestoreie: "hardwarestore_ie",
            building_hardwarestorecedamaged: "hardwarestore_iedamaged",
            multi_gasstation: "medium_gas_station",
            building_restaurantsushi: "sushi_restaurant",
            multi_terraceplaza: "terrace_plaza_mall"
        },
        wasteland: {
            multi_alienresearch: "abandoned_hangar",
            multi_airforcebase: "abandoned_hangar",
            multi_laboratory: "c07_laboratory",
            building_factorya: "factory_a",
            building_factoryb: "factory_b",
            building_factorycdamaged: "factory_cdamaged",
            multi_arcfurnace: "foundry",
            multi_militarybase: "military_base",
            multi_militaryradiocamp: "militery_radio_camp",
            multi_nuclearpowerplant: "nuclear_power_plant",
            building_processingunita: "processing_unit",
            multi_pumpjack: "pumpjack_site",
            multi_storageyard: "storage_yard",
            building_warehousea: "warehouse_a",
            building_warehouseadamaged: "factory_adamaged",
            building_warehouseb: "warehouse_b",
            building_warehousebdamaged: "warehouse_bdamaged",
            building_wastelandgasstation: "wasteland_gas_station",
            multi_workerquarters: "workers_quarters"
        },
    }
    /** @param {VisitedStore} store */
    constructor(store) { /** @type {VisitedStore} */ this.store = store }
    /**
     * 构建带雷达数据的 tooltip
     * @param {mcjty.lostradar.data.MapPalette$PaletteEntry} entry
     * @param {number} cx @param {number} cz @param {string} dim
     * @returns {string[]}
     */
    build(entry, cx, cz, dim) {
        /** @type {string[]} */
        const lines = []
        const buildings = Array.from(entry.buildings())
        if (buildings.length === 0) return lines

        let name = entry.name()
        let localized = utils.transkey(entry.translatableKey())
        if (localized && localized !== entry.translatableKey()) name = localized
        let region = RadarTooltip.ICON_MAP[`${entry.iconU()}_${entry.iconV()}`]
        let registered = DCAdvancement.isDone(buildings[0])
        let visited = this.store.getTime(dim, `${cx},${cz}`) != null

        lines.push(`§e${name} §7(${entry.name()})`)
        if (region) lines.push(` §8-§7 区域: ${region.name}`)
        lines.push(` §8-§7 收集: ${registered ? '§a已注册' : '§c未注册'}`)
        lines.push(` §8-§7 去过: ${visited ? '§a已去过' : '§c未去过'}`)
        lines.push(`§8[§6H键§8] ${marker.enabled ? '显示标记' : '隐藏标记'}`)
        lines.push(`§8[§6Shift+左键§8] ${visited ? '取消标记' : '标记去过'}`)
        lines.push(`§8[§6Alt+左键§8] 跳转JEI`)
        // buildings.forEach(v => { lines.push(`${v}`) })
        return lines
    }
    /**
     * 构建无雷达数据但已去过的简化 tooltip
     * @param {number} cx @param {number} cz
     * @param {number} visitedTime 时间戳
     * @returns {string[]}
     */
    buildVisitedOnly(cx, cz, visitedTime) {
        const timeStr = new Date(visitedTime).toLocaleString()
        return [` §8-§7 去过: §7(${timeStr})`, ` §8-§7 区块: §f${cx}, ${cz}`, `§8[Shift+左键] 取消标记`]
    }
}

class Button {
    /**
     * @param {Draw2D} parent
     * @param {{
     *  x:number,y:number,width:number,height:number,
     *  enabled:boolean|(self:Button)=>boolean,
     *  text:string|(self:Button,enabled:boolean)=>string,
     *  onClick:(self:Button,event:Event)=>void,
     *  onHover:(self:Button,event:Event)=>void
     * }} opts 
     */
    constructor(parent, opts) {
        const { x, y, width, height, enabled, text, onClick, onHover } = opts
        this.parent = parent
        /** @type {{text:Text,background:Rect}} */
        this.elements = {}

        this._textFn, this.text = text ?? ''
        this._enabledFn, this.enabled = enabled ?? false
        this.x = x ?? 0
        this.y = y ?? 0
        this.width = width ?? 0
        this.height = height ?? 0
        this.onClick = onClick ?? ((v) => { })
        this.onHover = onHover ?? ((v) => { })
    }

    get enabled() { return this._enabledFn(this) }
    set enabled(v) { this._enabledFn = this.isFunction(v) ? v : v }
    get text() { return this._textFn(this) }
    set text(v) { this._textFn = this.isFunction(v) ? v : v }
    isFunction(v) { return typeof v == 'function' }
    buildandAdd() {
        this.remove()
        this.elements['background'] = this.parent.rectBuilder()
            .pos1(this.x | 0, this.y | 0).size(this.width, this.height)
            .color(0x000000).alpha(200).buildAndAdd()
        this.elements['text'] = this.parent.textBuilder()
            .scale(3 / Hud.getScaleFactor()).text(this.text)
            .color(0xFFFFFF).align(this.elements['background'], 'CenterOnCenter', 'CenterOnCenter')
            .buildAndAdd()
        return this
    }
    update() {
        this.elements['text'].setText(this.text)
            .align(this.elements['background'], 'CenterOnCenter', 'CenterOnCenter')
        return this
    }
    remove() {
        Object.values(this.elements).forEach(v => this.parent.reAddElement(v))
        this.elements = {}
    }
    /** @param {Event} event  */
    focus(event) {
        let dx = event.mouse.getX() - this.x, dy = event.mouse.getY() - this.y
        return dx > 0 && dy > 0 && dx < this.width && dy < this.height
    }
    /** @param {Event} event  */
    tick(event) {
        this.update()
        if (event.consumed) return
        if (this.focus(event)) {
            this.onHover(this, event)
            if (event.click()) {
                if (!this.isFunction(this._enabledFn))
                    this.enabled = !this.enabled
                this.onClick(this, event)
            }
            event.consumed = true
        }
    }
}
function main() {
    overlay = new XaeroOverlayManager().register()
    marker = new RadarMarker(overlay, visitedStore)

    listenters['GuiMap'] = JsMacros.on('OpenScreen', JavaWrapper.methodToJava(() => {
        const screen = Hud.getOpenScreen()
        bus.remove(filter_listener)
        tipDraw = null
        if (screen && Reflection.getClassName(screen) == 'xaero.map.gui.GuiMap') {
            DCAdvancement.loads()
            let guimap = new WorldMap(screen)
            let tipRegion = { x: 0, y: 0, width: guimap.width, height: guimap.height }
            const buildingHover = (event) => {
                const cx = Math.floor(guimap.mouseBlockPosX / 16)
                const cz = Math.floor(guimap.mouseBlockPosZ / 16)
                const dim = World.getDimension()
                let lines = []
                let biome = guimap.getBiomeFromTexture(guimap.caveLayer, cx << 4, cz << 4)
                if (!(EXCLUDE_UNLOADED_CHUNKS && biome == null)) {
                    let entry = utils.getRadarData(cx, cz)
                    if (entry) {
                        lines = radarTooltip.build(entry, cx, cz, dim)
                    } else {
                        const vt = visitedStore.getTime(dim, `${cx},${cz}`)
                        if (vt != null) lines = radarTooltip.buildVisitedOnly(cx, cz, vt)
                    }
                }
                tipDraw.tooltips = [{ tips: lines }, { x: 20, y: 45, tips: LootrPanel.current() }]
            }
            tipDraw = new Draw2DUtils(tipRegion)
            screen.addDraw2D(tipDraw.target, 0, 0, 0, 0)
            let btns = []
            btns.push(
                new Button(tipDraw.target, {
                    x: 30 + btns.length * 25, y: 8, width: 20, height: 16,
                    enabled: (self) => marker.enabled,
                    text: (self) => `${self.enabled ? '§a' : '§c'}高亮`,
                    onClick: (self, event) => {
                        let cx = guimap.mouseBlockPosX >> 4, cz = guimap.mouseBlockPosZ >> 4
                        let key = `${cx},${cz}`, dim = World.getDimension()
                        marker.toggle()
                        self.update()
                        marker.rebuild(cx, cz, dim, true)
                    },
                    onHover: (self, event) => {
                        tipDraw.tooltips = [{ tips: [`§8[§6H§8]§f 当前模式: ${self.enabled ? '高亮' : '隐藏'}建筑标记`] }]
                    }
                }).buildandAdd()
            )
            btns.push(
                new Button(tipDraw.target, {
                    x: 30 + btns.length * 25, y: 8, width: 20, height: 16,
                    enabled: (self) => marker.iconEnabled,
                    text: (self) => `${self.enabled ? '§a' : '§c'}图标`,
                    onClick: (self, event) => {
                        let cx = guimap.mouseBlockPosX >> 4, cz = guimap.mouseBlockPosZ >> 4
                        let key = `${cx},${cz}`, dim = World.getDimension()
                        marker.toggleIcon()
                        self.update()
                        marker.rebuild(cx, cz, dim, true)
                    },
                    onHover: (self, event) => {
                        tipDraw.tooltips = [{ tips: [`§f 当前模式: ${self.enabled ? '显示' : '隐藏'}小图标`] }]
                    }
                }).buildandAdd(),
            )
            btns.push(
                new Button(tipDraw.target, {
                    x: 30 + btns.length * 25, y: 8, width: 20, height: 16,
                    enabled: (self) => marker.levelEnabled,
                    text: (self) => `${self.enabled ? '§a' : '§c'}区域`,
                    onClick: (self, event) => {
                        let cx = guimap.mouseBlockPosX >> 4, cz = guimap.mouseBlockPosZ >> 4
                        let key = `${cx},${cz}`, dim = World.getDimension()
                        marker.toggleLevel()
                        self.update()
                        marker.rebuild(cx, cz, dim, true)
                    },
                    onHover: (self, event) => {
                        tipDraw.tooltips = [{ tips: [`§f 当前模式: ${self.enabled ? '显示' : '隐藏'}区域等级标识`] }]
                    }
                }).buildandAdd()
            )
            btns.push(
                new Button(tipDraw.target, {
                    x: 30 + btns.length * 25, y: 8, width: 20, height: 16,
                    enabled: (self) => JEIAPI.isOffline(),
                    text: (self) => `${!self.enabled ? '§a' : '§c'}JEI`,
                    onClick: (self, event) => { JEIAPI.toggleOffline(); self.update() },
                    onHover: (self, event) => {
                        tipDraw.tooltips = [{ tips: [`§f 当前模式: ${self.enabled ? '侧边栏展示' : 'JEI查看'}战利品`] }]
                    }
                }).buildandAdd()
            )

            // ==================== 按键监听 ====================
            /** @type {string?} 上次查询的区块 key */
            let last_key = null
            let tick_counter = 0

            filter_listener = bus.addListener(event => {
                let pressedKeys = event.keys
                if (pressedKeys.length == 0 && ++tick_counter % 3 !== 0) return
                tick_counter = 0
                // 读鼠标区块
                let cx = guimap.mouseBlockPosX >> 4, cz = guimap.mouseBlockPosZ >> 4
                let key = `${Math.ceil(cx / MOUSE_MOVE_MIN_CHUNK_STEP)},${Math.ceil(cz / MOUSE_MOVE_MIN_CHUNK_STEP)}`, dim = World.getDimension()
                // ---- 鼠标换区块：重建周边 element ----
                if (key !== last_key)
                    last_key = key, marker.rebuild(cx, cz, dim)
                for (let btn of btns) {
                    if (event.consumed) break
                    btn.tick(event)
                }
                if (event.consumed) return
                buildingHover(event)
                // ---- H 键：切换标记渲染 ----
                if (event.click(Event.KEY_H)) { marker.toggle(); btns[1]?.update(); marker.rebuild(cx, cz, dim, true) }
                else if (event.click('key.keyboard.a')) { LootrPanel.prevpage() }
                else if (event.click('key.keyboard.d')) { LootrPanel.nextpage() }
                else if (event.click(Event.LEFTCLICK)) {
                    if (pressedKeys.includes(Event.ALT)) {
                        // ---- Alt+左键：切换到战利品页面 ----
                        let entry = utils.getRadarData(cx, cz)
                        if (entry) {
                            let buildings = Array.from(entry.buildings())
                            if (buildings.length > 0) {
                                let callback = (v) => {
                                    let type = Reflection.getClassName(v)
                                    if (type == 'com.bawnorton.dcsharp.client.compat.lostcities.jei.LostCitiesLootRecipe') {
                                        return `${v.building()}`.includes(entry.name())
                                    } else if (type == 'com.yanny.ali.jei.compatibility.jei.RecipeHolder') {
                                        return buildings.some(x =>
                                            `${v.type().id()}`.includes(`${x}`.replace(entry.name(), 'chests') + '/'))
                                    }
                                    return buildings.some(x => `${v.building}`.includes(entry.name()))
                                }
                                if (JEIAPI.isOffline() || !JEIAPI.show(callback) > 0) {
                                    LootrPanel.reset()
                                    LootrPanel.title = `§6战利品信息: ${utils.transkey(entry.translatableKey())}`
                                    LootrPanel.list = JEIAPI.pretty(callback)
                                }
                            }
                        }
                    } else if (pressedKeys.includes(Event.SHIFT)) {
                        // ---- Shift+左键：切换已去过状态 ----
                        if (utils.markChunkAt(cx, cz, dim, true))
                            last_key = null, marker.rebuild(cx, cz, dim, true)
                    } else LootrPanel.reset()
                }
            })
        }
    }))
    let latest_interact = ''
    listenters['BuildingRegister'] = JsMacros.on("InteractBlock", JavaWrapper.methodToJava((e, ctx) => {
        if (e.offhand) return
        let id = `${e.block.getId()}`
        let catalog = 'deceasedcraft:building_catalog'
        let player = Player.getPlayer()
        let mainhand = player.getMainHand().getItemId()
        let offhand = player.getOffHand().getItemId()
        let pos = e.block.getBlockPos()
        let cx = pos.getX() >> 4, cz = pos.getZ() >> 4, dim = World.getDimension()
        let key = `${cx},${cz}`
        let entry = utils.getRadarData(cx, cz)
        if (entry) {
            let buildings = Array.from(entry.buildings())
            if (buildings.length > 0) {
                if (/lootr_/.test(id))
                    utils.markChunkAt(cx, cz, dim, false, true)
                if (mainhand == catalog || offhand == catalog) {
                    Client.waitTick(10)
                    DCAdvancement.loads()
                }
                if (latest_interact != key && !DCAdvancement.isDone(buildings[0])) {
                    let biomelevel = MarkerState.getBiomelargeImageKey(World.getBiome())
                    let icon = RadarTooltip.ICON_MAP[`${entry.iconU()}_${entry.iconV()}`]
                    let name = `建筑 §6${utils.transkey(entry.translatableKey())}(${key}) §7 `
                    if (biomelevel == icon.largeImageKey)
                        Chat.actionbar(`${name}尚未注册`)
                    else
                        Chat.actionbar(`${name}需前往 ${icon.name} §7注册`)
                }
                marker?.rebuild(cx, cz, dim, true, 5)
            }
        }
        latest_interact = key
    }))
}

/** 清理 */
function teardown() {
    if (marker) { marker.clear(); marker = null }
    if (overlay) { overlay.unregister(); overlay = null }
    tipDraw = null
}

// ==================== 全局实例 ====================
const bus = new EventBus()
const visitedStore = new VisitedStore(
    // 读取路径（按优先级：存档内新路径 → 带存档 ID 旧路径 → 通用旧路径）
    () => {
        const id = World.getWorldIdentifier()
        const saveDir = file.getParent().replace(/config\\jsMacros.+/, '') + `saves/${id.replace('LOCAL_', '')}`
        const paths = []
        if (FS.exists(saveDir)) paths.push(`${saveDir}/data/lostradar_visited.json`)
        paths.push(`data/lostradar_visited_${id}.json`)
        paths.push(`lostradar_visited_${id}.json`)
        paths.push(`lostradar_visited.json`)
        return paths
    },
    // 写入路径（统一放存档内；存档不存在则回退）
    () => {
        const id = World.getWorldIdentifier()
        const saveDir = file.getParent().replace(/config\\jsMacros.+/, '') + `saves/${id.replace('LOCAL_', '')}`
        return FS.exists(saveDir) ? `${saveDir}/data/lostradar_visited.json` : `data/lostradar_visited_${id}.json`
    }
)
const radarTooltip = new RadarTooltip(visitedStore)
// ==================== 主逻辑 ====================
let listenters = {}
/** @type {string?} filter_listener 监听 id */
let filter_listener = null
/** @type {string?} 上次记录的玩家所在区块 key（自动记录用） */
let last_player_key = null
/** @type {XaeroOverlayManager?} */
let overlay = null
/** @type {RadarMarker?} */
let marker = null
/** @type {Draw2DUtils?} tooltip 专用画布 */
let tipDraw = null

try {
    JsMacros.assertEvent(event, 'Service')
    event.stopListener = JavaWrapper.methodToJava(() => { _listener.off(); toggleEnabled(false); })
    toggleEnabled(true)
} catch { toggleEnabled() }

if (isEnabled()) {
    MarkerState.init()
    bus.start()
    main()
    _listener.step = 5
    _listener.on(() => {
        JEIAPI.init()
        let chunk = Player.getPlayer()?.getChunk()
        if (!chunk) return
        let x = chunk.getChunkX(), z = chunk.getChunkZ()
        let dim = World.getDimension()
        let playerKey = `${World.getWorldIdentifier()}|${dim}|${x},${z}`
        if (playerKey !== last_player_key) {
            let isWorldChange = !playerKey.startsWith(last_player_key?.split('|')[0])
            last_player_key = playerKey
            marker?.rebuild(x, z, dim, true, isWorldChange ? 30 : 5)
        }
    }).offHandle = () => {
        teardown()
        bus?.stop()
        Hud?.clearDraw2Ds()
        Object.keys(listenters).forEach(v => JsMacros.off(listenters[v]))
    }
}
