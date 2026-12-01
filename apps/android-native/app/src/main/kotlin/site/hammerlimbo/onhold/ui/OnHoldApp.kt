// The app's navigation, as the web app's shell: four tabs (Call, Saved menus,
// Past calls, Plans) on a NavigationBar on phones and a NavigationRail on a
// Wide_Window, a past call's details inside the Past calls tab, and the live
// call as a full-screen route above them with neither. System Back on Call
// leaves the app; Back from another tab returns to Call, and from a past
// call's details to the list. Tapping the tab you are in returns to its root.
package site.hammerlimbo.onhold.ui

import androidx.annotation.StringRes
import androidx.compose.animation.AnimatedContentTransitionScope
import androidx.compose.animation.EnterTransition
import androidx.compose.animation.ExitTransition
import androidx.compose.animation.core.FastOutLinearInEasing
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.LinearOutSlowInEasing
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.text.TextAutoSize
import androidx.compose.foundation.text.BasicText
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.windowInsetsTopHeight
import androidx.compose.ui.graphics.Brush
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.consumeWindowInsets
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.width
import androidx.compose.material3.Icon
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarDefaults
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.material3.NavigationRail
import androidx.compose.material3.NavigationRailItem
import androidx.compose.material3.NavigationRailItemDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.unit.em
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.navigation.NavBackStackEntry
import androidx.navigation.NavDestination
import androidx.navigation.NavDestination.Companion.hasRoute
import androidx.navigation.NavDestination.Companion.hierarchy
import androidx.navigation.NavGraph.Companion.findStartDestination
import androidx.navigation.NavHostController
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController
import androidx.navigation.toRoute
import kotlinx.serialization.Serializable
import kotlin.reflect.KClass
import kotlinx.coroutines.launch
import site.hammerlimbo.onhold.OnHoldApplication
import site.hammerlimbo.onhold.R
import site.hammerlimbo.onhold.call.CallService
import site.hammerlimbo.onhold.call.CallViewModel
import site.hammerlimbo.onhold.live.Connection
import site.hammerlimbo.onhold.live.LiveCallSession
import site.hammerlimbo.onhold.net.StartResult
import site.hammerlimbo.onhold.ui.live.LiveCallScreen
import site.hammerlimbo.onhold.ui.live.LocalCallCopy
import site.hammerlimbo.onhold.ui.live.realCopy
import site.hammerlimbo.onhold.ui.live.sampleCopy
import site.hammerlimbo.onhold.ui.newcall.CallForm
import site.hammerlimbo.onhold.ui.newcall.NewCallModel
import androidx.navigation.toRoute
import site.hammerlimbo.onhold.ui.newcall.NewCallScreen
import androidx.compose.runtime.CompositionLocalProvider
import site.hammerlimbo.onhold.ui.motion.rememberReducedMotion
import site.hammerlimbo.onhold.ui.pastcalls.PastCallScreen
import site.hammerlimbo.onhold.ui.pastcalls.PastCallsScreen
import site.hammerlimbo.onhold.ui.plans.PlansScreen
import site.hammerlimbo.onhold.ui.saved.SavedMenusScreen
import site.hammerlimbo.onhold.ui.start.StartScreen
import site.hammerlimbo.onhold.ui.start.openNotificationSettings
import site.hammerlimbo.onhold.ui.start.rememberNotificationPermission
import site.hammerlimbo.onhold.ui.theme.OnHoldColors
import site.hammerlimbo.onhold.ui.theme.SeamEdge
import site.hammerlimbo.onhold.ui.theme.benchGrid
import site.hammerlimbo.onhold.ui.theme.stitchedSeam

/** The Call destination: the start screen. */
@Serializable
data object StartRoute

/** The real-call page of the Call tab: sign in, choose a company, call. */
@Serializable
data class NewCallRoute(val companyId: String? = null)

/** The live call, full screen, above the destinations. */
@Serializable
data object LiveCallRoute

@Serializable
data object SavedRoute

@Serializable
data object PastCallsRoute

/** One past call's details, inside the Past calls tab. */
@Serializable
data class PastCallRoute(val id: String)

@Serializable
data object PlansRoute

/** The four tabs: each one's root route, and every route that belongs to it (the root and its details). */
enum class AppTab(
    val route: Any,
    @param:StringRes val label: Int,
    val icon: ImageVector,
    val within: List<KClass<*>> = listOf(route::class),
) {
    // The Call tab opens New call, as the web app's /app does (the sample sticker sits on it).
    Call(NewCallRoute(), R.string.nav_call, AppIcons.Handset, listOf(NewCallRoute::class, StartRoute::class)),
    SavedMenus(SavedRoute, R.string.nav_saved, AppIcons.MapCards),
    PastCalls(PastCallsRoute, R.string.nav_past_calls, AppIcons.History, listOf(PastCallsRoute::class, PastCallRoute::class)),
    Plans(PlansRoute, R.string.nav_plans, AppIcons.PriceTag),
}

private fun NavDestination?.isOn(route: KClass<*>): Boolean =
    this?.hierarchy?.any { it.hasRoute(route) } == true

private fun NavDestination?.isOn(route: Any): Boolean = isOn(route::class)

private fun NavDestination?.isIn(tab: AppTab): Boolean = tab.within.any { isOn(it) }

/** Opens a destination as Material's navigation does: one copy of each, state kept, Call at the root. */
private fun NavHostController.openDestination(route: Any) {
    navigate(route) {
        popUpTo(graph.findStartDestination().id) { saveState = true }
        launchSingleTop = true
        restoreState = true
    }
}

/** A tab tapped: open it, or, when already in it, go back to its root (a past call's details back to the list). */
private fun NavHostController.openTab(tab: AppTab, current: NavDestination?) {
    if (current.isIn(tab)) {
        if (!current.isOn(tab.route)) popBackStack(tab.route, inclusive = false)
    } else {
        openDestination(tab.route)
    }
}

/**
 * @param openLiveCall true after a call notification was tapped: the live call
 * opens (when there is a call to show) and [onLiveCallOpened] clears the request.
 */
@Composable
fun OnHoldApp(
    window: AppWindow,
    callViewModel: CallViewModel,
    openLiveCall: Boolean = false,
    onLiveCallOpened: () -> Unit = {},
) {
    val nav = rememberNavController()
    val entry by nav.currentBackStackEntryAsState()
    val destination = entry?.destination
    LaunchedEffect(openLiveCall) {
        if (!openLiveCall) return@LaunchedEffect
        // After the process was gone the session is new, with no call: stay on Start.
        if (callViewModel.liveCallId.value != null || callViewModel.delivered.isNotEmpty()) {
            nav.navigate(LiveCallRoute) { launchSingleTop = true }
        }
        onLiveCallOpened()
    }
    val showNavigation = !destination.isOn(LiveCallRoute)
    AppShell(
        window = window,
        selected = AppTab.entries.firstOrNull { destination.isIn(it) },
        showNavigation = showNavigation,
        onOpen = { nav.openTab(it, destination) },
    ) { modifier ->
        AppNavHost(nav = nav, window = window, callViewModel = callViewModel, modifier = modifier)
    }
}

/**
 * The app's frame: the bench and its grid edge to edge, under the system
 * bars, the bar and the rail; the tabs on a NavigationBar at the bottom of a
 * phone or a NavigationRail at the start of a Wide_Window, behind a stitched
 * seam; and [content] in the rest, its insets on the navigation's side
 * already taken. With [showNavigation] false (the live call) the content
 * has the whole window. The store screenshots frame each tab with it too.
 */
@Composable
fun AppShell(
    window: AppWindow,
    selected: AppTab?,
    showNavigation: Boolean,
    onOpen: (AppTab) -> Unit,
    content: @Composable (Modifier) -> Unit,
) {
    Box(Modifier.fillMaxSize().benchGrid()) {
        if (window.wide) {
            Row(Modifier.fillMaxSize()) {
                if (showNavigation) {
                    AppRail(selected, onOpen)
                    Box(Modifier.fillMaxHeight().width(14.dp).stitchedSeam(SeamEdge.Start))
                }
                content(
                    Modifier
                        .weight(1f)
                        .fillMaxHeight()
                        .then(
                            if (showNavigation) {
                                Modifier.consumeWindowInsets(WindowInsets.safeDrawing.only(WindowInsetsSides.Start))
                            } else {
                                Modifier
                            },
                        ),
                )
            }
        } else {
            Column(Modifier.fillMaxSize()) {
                content(
                    Modifier
                        .weight(1f)
                        .fillMaxWidth()
                        .then(
                            if (showNavigation) {
                                Modifier.consumeWindowInsets(WindowInsets.safeDrawing.only(WindowInsetsSides.Bottom))
                            } else {
                                Modifier
                            },
                        ),
                )
                if (showNavigation) {
                    Box(Modifier.fillMaxWidth().height(14.dp).stitchedSeam(SeamEdge.Top))
                    AppBar(selected, onOpen)
                }
            }
        }
        // The status bar's scrim (DESIGN.md: the bench): what scrolls under the bar fades out beneath its icons.
        Box(
            Modifier
                .fillMaxWidth()
                .windowInsetsTopHeight(WindowInsets.statusBars)
                .background(Brush.verticalGradient(listOf(OnHoldColors.Canvas.copy(alpha = 0.92f), OnHoldColors.Canvas.copy(alpha = 0f)))),
        )
    }
}

@Composable
private fun AppNavHost(
    nav: NavHostController,
    window: AppWindow,
    callViewModel: CallViewModel,
    modifier: Modifier = Modifier,
) {
    val reduced = rememberReducedMotion()
    val app = LocalContext.current.applicationContext as OnHoldApplication
    // Saved menus and past calls, read once for every tab, so none opens empty.
    val saved by app.savedState.collectAsStateWithLifecycle()
    val storeScope = rememberCoroutineScope()
    val forget: () -> Unit = { storeScope.launch { app.savedStore.forgetAll() } }
    val axis = with(LocalDensity.current) { SHARED_AXIS_DISTANCE.roundToPx() }
    // The Call tab's real-call flow, kept for the whole app so a step survives moving between tabs.
    val modelScope = rememberCoroutineScope()
    val newCallModel = remember(app) {
        NewCallModel(app.server, modelScope) { request, company ->
            val result = app.liveSession.start(request, company)
            if (result is StartResult.Started) app.activeCall.show(app.liveSession)
            result
        }
    }
    val appContext = LocalContext.current
    // An empty Saved menus, Past calls or Plans offers the sample: it starts at once, as the web's sample card does.
    val runSample: () -> Unit = {
        if (callViewModel.liveCallId.value == null && callViewModel.start() != null) CallService.start(appContext)
        nav.navigate(LiveCallRoute) { launchSingleTop = true }
    }
    NavHost(
        navController = nav,
        startDestination = NewCallRoute(),
        modifier = modifier,
        enterTransition = { enter(reduced, forward = true, axis) },
        exitTransition = { exit(reduced, forward = true, axis) },
        popEnterTransition = { enter(reduced, forward = false, axis) },
        popExitTransition = { exit(reduced, forward = false, axis) },
    ) {
        composable<StartRoute> {
            val context = LocalContext.current
            val liveCallId by callViewModel.liveCallId.collectAsStateWithLifecycle()
            // From the tap until the live route opens, further taps are ignored,
            // so one tap never starts two replays (the brief's "Starting" state).
            var starting by remember { mutableStateOf(false) }
            val openCall = {
                // Still on screen here (the tap, or the permission dialog just closed), so the
                // foreground service may start; it keeps the call running in the background.
                if (callViewModel.liveCallId.value == null && callViewModel.start() != null) {
                    CallService.start(context)
                }
                nav.navigate(LiveCallRoute) { launchSingleTop = true }
            }
            // Whatever the answer to the system dialog, the call starts: the tap still counts as the one tap.
            val permission = rememberNotificationPermission(onAnswered = openCall)
            StartScreen(
                layout = window.start,
                callLive = liveCallId != null,
                notificationAccess = permission.access,
                onCall = {
                    if (!starting) {
                        starting = true
                        if (liveCallId == null && permission.shouldAsk) permission.request() else openCall()
                    }
                },
                onTurnOnNotifications = { openNotificationSettings(context) },
                onRealCall = { nav.navigate(NewCallRoute()) { launchSingleTop = true } },
            )
        }
        composable<NewCallRoute> { entry ->
            val route = entry.toRoute<NewCallRoute>()
            val context = LocalContext.current
            val liveCallId by callViewModel.liveCallId.collectAsStateWithLifecycle()
            NewCallScreen(
                model = newCallModel,
                wide = window.wide,
                initialForm = CallForm(companyId = route.companyId),
                callLive = liveCallId != null,
                onSample = {
                    if (callViewModel.liveCallId.value == null && callViewModel.start() != null) CallService.start(context)
                    nav.navigate(LiveCallRoute) { launchSingleTop = true }
                },
                onBackToCall = { nav.navigate(LiveCallRoute) { launchSingleTop = true } },
                onStarted = {
                    CallService.start(context)
                    nav.navigate(LiveCallRoute) { launchSingleTop = true }
                },
            )
        }
        composable<LiveCallRoute> {
            val context = LocalContext.current
            val host by callViewModel.host.collectAsStateWithLifecycle()
            val real = host as? LiveCallSession
            val connection = real?.connection?.collectAsStateWithLifecycle()?.value
            val copy = real?.let { realCopy(it.companyName ?: "the company", reconnecting = connection == Connection.Reconnecting) } ?: sampleCopy()
            // System Back pops to where the call was started from, with the call still running; only End call ends it.
            CompositionLocalProvider(LocalCallCopy provides copy) {
                LiveCallScreen(
                    viewModel = callViewModel,
                    layout = window.live,
                    // A real call's "Start another call": the New call form.
                    onBackToStart = { nav.navigate(NewCallRoute()) { launchSingleTop = true } },
                    // The ended call is saved: its tab opens with the new call on top.
                    onSeePastCalls = { nav.openDestination(PastCallsRoute) },
                    // The sample's two ways on: run it again here, or call a real company.
                    onRunSample = {
                        if (callViewModel.liveCallId.value == null && callViewModel.start() != null) CallService.start(context)
                    },
                    onCallReal = { nav.navigate(NewCallRoute()) { launchSingleTop = true } },
                    onSeeSaved = { nav.openDestination(SavedRoute) },
                )
            }
        }
        composable<SavedRoute> {
            SavedMenusScreen(
                saved = saved,
                wide = window.wide,
                onTryDemo = runSample,
                onForget = forget,
                onCallAgain = { id -> nav.navigate(NewCallRoute(id)) },
            )
        }
        composable<PastCallsRoute> {
            PastCallsScreen(
                saved = saved,
                wide = window.wide,
                onOpen = { id -> nav.navigate(PastCallRoute(id)) { launchSingleTop = true } },
                onTryDemo = runSample,
                onForget = forget,
            )
        }
        composable<PastCallRoute> { entry ->
            val id = entry.toRoute<PastCallRoute>().id
            val call = saved?.calls?.firstOrNull { it.id == id }
            // Forgotten while open (Forget on another tab): back to the list, not a dead end.
            val gone = saved != null && call == null
            LaunchedEffect(gone) { if (gone) nav.popBackStack(PastCallsRoute, inclusive = false) }
            PastCallScreen(call = call, wide = window.wide, onBack = { nav.popBackStack() })
        }
        composable<PlansRoute> {
            PlansScreen(wide = window.wide, onTryDemo = runSample)
        }
    }
}

// ----- Transitions: Material's shared axis into and out of the live call and a past call's
// details, fade-through between the tabs, a cut when motion is removed. Predictive Back plays
// the pop transitions as the gesture moves. -----

/** Going into or out of a screen above a tab: the live call, or one past call's details. */
private fun AnimatedContentTransitionScope<NavBackStackEntry>.involvesLiveCall(): Boolean =
    listOf(initialState.destination, targetState.destination).any { it.isOn(LiveCallRoute) || it.isOn(PastCallRoute::class) }

// Material's values: shared axis slides 30 dp over 300 ms, the outgoing screen fading in the
// first 90 ms and the incoming one in the last 210; fade-through scales in from 92%.
private const val SHARED_AXIS_MS = 300
private val SHARED_AXIS_DISTANCE = 30.dp
private const val FADE_THROUGH_IN_MS = 210
private const val FADE_THROUGH_OUT_MS = 90

/** [axis] is the shared axis's slide in px. */
private fun AnimatedContentTransitionScope<NavBackStackEntry>.enter(reduced: Boolean, forward: Boolean, axis: Int): EnterTransition =
    when {
        reduced -> EnterTransition.None
        involvesLiveCall() ->
            slideInHorizontally(tween(SHARED_AXIS_MS, easing = FastOutSlowInEasing)) { if (forward) axis else -axis } +
                fadeIn(tween(FADE_THROUGH_IN_MS, delayMillis = FADE_THROUGH_OUT_MS, easing = LinearOutSlowInEasing))
        else ->
            fadeIn(tween(FADE_THROUGH_IN_MS, delayMillis = FADE_THROUGH_OUT_MS)) +
                scaleIn(tween(FADE_THROUGH_IN_MS, delayMillis = FADE_THROUGH_OUT_MS), initialScale = 0.92f)
    }

private fun AnimatedContentTransitionScope<NavBackStackEntry>.exit(reduced: Boolean, forward: Boolean, axis: Int): ExitTransition =
    when {
        reduced -> ExitTransition.None
        involvesLiveCall() ->
            slideOutHorizontally(tween(SHARED_AXIS_MS, easing = FastOutSlowInEasing)) { if (forward) -axis else axis } +
                fadeOut(tween(FADE_THROUGH_OUT_MS, easing = FastOutLinearInEasing))
        else -> fadeOut(tween(FADE_THROUGH_OUT_MS))
    }

// ----- Navigation bar and rail -----

/** Material's navigation label role, with sentence-case tracking (labelMedium's is for uppercase section labels). */
private val NavLabel: TextStyle
    @Composable get() = MaterialTheme.typography.labelMedium.copy(letterSpacing = 0.01.em)

/**
 * A tab's label on one line at any font size: it keeps the user's size where
 * it fits and steps down to fit the item's width, never below 10 sp.
 */
@Composable
private fun NavText(text: String) {
    val style = NavLabel
    BasicText(
        text = text,
        style = style.copy(color = LocalContentColor.current),
        maxLines = 1,
        autoSize = TextAutoSize.StepBased(minFontSize = 10.sp, maxFontSize = style.fontSize, stepSize = 0.5.sp),
    )
}

@Composable
private fun AppBar(selected: AppTab?, open: (AppTab) -> Unit) {
    NavigationBar(
        containerColor = Color.Transparent,
        tonalElevation = 0.dp,
        windowInsets = NavigationBarDefaults.windowInsets,
    ) {
        val colors = NavigationBarItemDefaults.colors(
            selectedIconColor = OnHoldColors.Text,
            selectedTextColor = OnHoldColors.Text,
            // A pill a person can find: line-3 on the bench is 3.4:1 (DESIGN.md, the Visible Boundary Rule).
            indicatorColor = OnHoldColors.Line3,
            unselectedIconColor = OnHoldColors.Text2,
            unselectedTextColor = OnHoldColors.Text2,
        )
        for (item in AppTab.entries) {
            NavigationBarItem(
                selected = item == selected,
                onClick = { open(item) },
                icon = { Icon(item.icon, contentDescription = null) },
                label = { NavText(stringResource(item.label)) },
                alwaysShowLabel = true,
                colors = colors,
            )
        }
    }
}

@Composable
private fun AppRail(selected: AppTab?, open: (AppTab) -> Unit) {
    NavigationRail(
        containerColor = Color.Transparent,
        windowInsets = WindowInsets.safeDrawing.only(WindowInsetsSides.Vertical + WindowInsetsSides.Start),
    ) {
        Spacer(Modifier.height(12.dp))
        val colors = NavigationRailItemDefaults.colors(
            selectedIconColor = OnHoldColors.Text,
            selectedTextColor = OnHoldColors.Text,
            // A pill a person can find: line-3 on the bench is 3.4:1 (DESIGN.md, the Visible Boundary Rule).
            indicatorColor = OnHoldColors.Line3,
            unselectedIconColor = OnHoldColors.Text2,
            unselectedTextColor = OnHoldColors.Text2,
        )
        for (item in AppTab.entries) {
            NavigationRailItem(
                selected = item == selected,
                onClick = { open(item) },
                icon = { Icon(item.icon, contentDescription = null) },
                label = { NavText(stringResource(item.label)) },
                alwaysShowLabel = true,
                colors = colors,
            )
        }
    }
}
