// What the map's lines and current node show at each moment of the call: the
// signal on the wire and the pager ring, as apps/web/src/map/signal.ts.
// Drawing only; the Call_Status stays the source of truth. Pure Kotlin.
package site.hammerlimbo.onhold.map

import site.hammerlimbo.onhold.core.CallEventBody
import site.hammerlimbo.onhold.core.CallStatus
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.min
import kotlin.math.sin

enum class MapSignal { Dialling, Menu, Hold, Answered, Joined, Still }

/** How the pager ring on the current node shows the call. */
enum class RingMode { Steady, Chase, Lit, Off }

enum class SignalTone { Amber, Green }

/** Arrows streaming along a line at [speed] dp a second, in [tone]. */
data class Current(val tone: SignalTone, val speed: Float)

object MapSignals {
    fun signalFor(status: CallStatus?): MapSignal = when (status) {
        null, CallStatus.Dialling -> MapSignal.Dialling
        CallStatus.Connected, CallStatus.InMenu -> MapSignal.Menu
        CallStatus.OnHold -> MapSignal.Hold
        CallStatus.PersonAnswered -> MapSignal.Answered
        CallStatus.Joined, CallStatus.TakenOver -> MapSignal.Joined
        CallStatus.Missed, CallStatus.Ended, CallStatus.CutOff -> MapSignal.Still
    }

    fun ringFor(status: CallStatus?): RingMode = when (status) {
        null, CallStatus.Dialling, CallStatus.Connected, CallStatus.InMenu -> RingMode.Steady
        CallStatus.OnHold -> RingMode.Chase
        CallStatus.PersonAnswered, CallStatus.Joined, CallStatus.TakenOver -> RingMode.Lit
        CallStatus.Missed, CallStatus.Ended, CallStatus.CutOff -> RingMode.Off
    }

    /**
     * What an edge carries. [latest] is the edge into the node the call is at
     * now, with no key pressed since.
     */
    fun currentFor(signal: MapSignal, active: Boolean, latest: Boolean): Current? {
        if (!active) return null
        return when (signal) {
            MapSignal.Menu -> if (latest) Current(SignalTone.Amber, 64f) else null
            MapSignal.Hold -> Current(SignalTone.Amber, 34f)
            MapSignal.Answered -> Current(SignalTone.Green, 120f)
            MapSignal.Joined -> Current(SignalTone.Green, 40f)
            MapSignal.Dialling, MapSignal.Still -> null
        }
    }

    /** The keys pressed since the last thing heard, or null. */
    fun pendingKey(events: List<CallEventBody>): String? {
        for (event in events.asReversed()) {
            when (event) {
                is CallEventBody.KeyPressed -> return event.keys
                is CallEventBody.MenuHeard, CallEventBody.OnHold, is CallEventBody.PersonDetected,
                is CallEventBody.CallEnded,
                -> return null
                else -> Unit
            }
        }
        return null
    }
}

/** The pager ring's geometry: twelve lights around the node the call is at now. */
object PagerRing {
    const val DOTS = 12

    /** From the node's edge to the centre line of the lights. */
    const val GAP = 10f
    const val DOT_RADIUS = 3.6f

    /** The still frame of the chase: the head and a short fading tail. */
    val STILL_CHASE = floatArrayOf(1f, 0.22f, 0.22f, 0.22f, 0.22f, 0.22f, 0.22f, 0.22f, 0.22f, 0.3f, 0.5f, 0.75f)

    /**
     * [count] points spaced evenly along a rounded rectangle of [width] by
     * [height] from its top-left corner, clockwise, starting half a step past
     * the middle of its top edge, so no light sits on the line in or out of
     * the node.
     */
    fun perimeterPoints(width: Float, height: Float, radius: Float, count: Int): List<MapPoint> {
        val r = min(radius, min(width / 2, height / 2))
        val top = width - 2 * r
        val side = height - 2 * r
        val arc = (PI.toFloat() * r) / 2
        val total = 2 * top + 2 * side + 4 * arc
        fun corner(cx: Float, cy: Float, from: Float, t: Float): MapPoint {
            val angle = from + (if (arc == 0f) 0f else t / arc) * (PI.toFloat() / 2)
            return MapPoint(cx + r * cos(angle), cy + r * sin(angle))
        }
        fun at(distance: Float): MapPoint {
            var s = ((distance % total) + total) % total
            if (s < top) return MapPoint(r + s, 0f)
            s -= top
            if (s < arc) return corner(width - r, r, -PI.toFloat() / 2, s)
            s -= arc
            if (s < side) return MapPoint(width, r + s)
            s -= side
            if (s < arc) return corner(width - r, height - r, 0f, s)
            s -= arc
            if (s < top) return MapPoint(width - r - s, height)
            s -= top
            if (s < arc) return corner(r, height - r, PI.toFloat() / 2, s)
            s -= arc
            if (s < side) return MapPoint(0f, height - r - s)
            s -= side
            return corner(r, r, PI.toFloat(), s)
        }
        return List(count) { i -> at(top / 2 + ((i + 0.5f) * total) / count) }
    }
}
