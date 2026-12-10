// 脚本名称: 捕星者跳过钓鱼小游戏
// 功能介绍: 检测到 StarCatcher 钓鱼小游戏界面时，自动修改内部状态直接通关。
// 依赖模组: jsmacros、StarCatcher (Starcatcher)
// 更新内容: v1.0 初始化脚本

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

try {
    JsMacros.assertEvent(event, 'Service')
    event.stopListener = JavaWrapper.methodToJava(() => { _listener.off(); toggleEnabled(false) })
    toggleEnabled(true)
} catch { toggleEnabled() }

const SCCompat = {
    FishingMinigameScreen: 'com.wdiscute.starcatcher.minigame.FishingMinigameScreen',
    isMinigameScreen(screen) {
        return screen && Reflection.getClassName(screen) == this.FishingMinigameScreen
    },
    findBobber() {
        let bobber = null
        for (let e of World.getEntities()) {
            let name = Reflection.getClassName(e.getRaw())
            if (/com.wdiscute.starcatcher.\w+.FishingBobEntity/.test(name)) {
                bobber = e.getRaw()
                break
            }
        }
        return bobber
    },
    isBiting() {
        let bobber = this.findBobber()
        return bobber && Reflection.getReflect(bobber).get('currentState') == 'BITING'
    },
    useRod() {
        Player.getInteractionManager().interactItem(
            /starcatcher:\w+_rod/.test(Player.getPlayer().getOffHand().getItemId()))
    },
    skipMinigame(screen) {
        const ref = Reflection.getReflect(screen)
        const hp = ref.get('hp')
        ref.set('progress', hp + 10)
        ref.set('progressSmooth', hp + 10)
        ref.set('treasureProgress', Math.max(ref.get('treasureProgress'), 101))
    },
}

if (isEnabled()) {
    const minigame = 'com.wdiscute.starcatcher.minigame.FishingMinigameScreen'
    let listenters = []
    listenters.push(JsMacros.on('OpenScreen', JavaWrapper.methodToJava(() => {
        if (!isEnabled()) return
        const screen = Hud.getOpenScreen()
        if (SCCompat.isMinigameScreen(screen)) {
            SCCompat.skipMinigame(screen)
            reel = true
        }
    })))
    let reel = false
    let skip = false
    _listener.on(() => {
        if (!skip && (SCCompat.isBiting() || reel)) {
            skip = true
            if (reel) {
                Client.waitTick(10)
                reel = false
            }
            SCCompat.useRod()
            skip = false
        }
    }).offHandle = () => {
        listenters.forEach(v => JsMacros.off(v))
        listenters = []
    }
}
