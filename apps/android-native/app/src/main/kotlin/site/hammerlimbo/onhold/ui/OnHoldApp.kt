// The app's navigation: three destinations (Call, Saved, Plans) on a
// NavigationBar on phones and a NavigationRail on a Wide_Window, and the live
// call as a full-screen route above them with neither. System Back on Call
// leaves the app; Back from Saved or Plans returns to Call.
package site.hammerlimbo.onhold.ui

import androidx.annotation.StringRes
import androidx.compose.animation.AnimatedContentTransitionScope
import androidx.compose.animation.EnterTransition
import androidx.compose.animation.ExitTransition
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.foundation.layout.Box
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
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.unit.dp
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
import kotlinx.serialization.Serializable
import site.hammerlimbo.onhold.R
import site.hammerlimbo.onhold.call.CallService
import site.hammerlimbo.onhold.call.CallViewModel
import site.hammerlimbo.onhold.ui.live.LiveCallScreen
import site.hammerlimbo.onhold.ui.motion.rememberReducedMotion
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

/** The live call, full screen, above the destinations. */
@Serializable
data object LiveCallRoute

@Serializable
data object SavedRoute

@Serializable
data object PlansRoute

private data class Destination(val route: Any, @param:StringRes val label: Int, val icon: ImageVector)

private val Destinations = listOf(
    Destination(StartRoute, R.string.nav_call, AppIcons.Handset),
    Destination(SavedRoute, R.string.nav_saved, AppIcons.MapCards),
    Destination(PlansRoute, R.string.nav_plans, AppIcons.PriceTag),
)

private fun NavDestination?.isOn(route: Any): Boolean =
    this?.hierarchy?.any { it.hasRoute(route::class) } == true

/** Opens a destination as Material's navigation does: one copy of each, state kept, Call at the root. */
private fun NavHostController.openDestination(route: Any) {
    navigate(route) {
        popUpTo(graph.findStartDestination().id) { saveState = true }
        launchSingleTop = true
        restoreState = true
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
    val open: (Any) -> Unit = { nav.openDestination(it) }
    // The bench and its grid run edge to edge, under the system bars, the bar and the rail.
    Box(Modifier.fillMaxSize().benchGrid()) {
        if (window.wide) {
            Row(Modifier.fillMaxSize()) {
                if (showNavigation) {
                    AppRail(destination, open)
                    Box(Modifier.fillMaxHeight().width(14.dp).stitchedSeam(SeamEdge.Start))
                }
                AppNavHost(
                    nav = nav,
                    window = window,
                    callViewModel = callViewModel,
                    modifier = Modifier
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
                AppNavHost(
                    nav = nav,
                    window = window,
                    callViewModel = callViewModel,
                    modifier = Modifier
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
                    AppBar(destination, open)
                }
            }
        }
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
    NavHost(
        navController = nav,
        startDestination = StartRoute,
        modifier = modifier,
        enterTransition = { enter(reduced, forward = true) },
        exitTransition = { exit(reduced, forward = true) },
        popEnterTransition = { enter(reduced, forward = false) },
        popExitTransition = { exit(reduced, forward = false) },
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
            )
        }
        composable<LiveCallRoute> {
            // System Back pops to Start with the call still running; only End call ends it.
            LiveCallScreen(
                viewModel = callViewModel,
                layout = window.live,
                onBackToStart = { nav.popBackStack(StartRoute, inclusive = false) },
            )
        }
        composable<SavedRoute> {
            PlaceholderScreen(stringResource(R.string.saved_title), stringResource(R.string.saved_placeholder))
        }
        composable<PlansRoute> {
            PlaceholderScreen(stringResource(R.string.plans_title), stringResource(R.string.plans_placeholder))
        }
    }
}

// ----- Transitions: shared axis into and out of the live call, fade-through between destinations, a cut when motion is removed -----

private fun AnimatedContentTransitionScope<NavBackStackEntry>.involvesLiveCall(): Boolean =
    initialState.destination.isOn(LiveCallRoute) || targetState.destination.isOn(LiveCallRoute)

private const val SHARED_AXIS_MS = 300
private const val FADE_THROUGH_IN_MS = 210
private const val FADE_THROUGH_OUT_MS = 90

private fun AnimatedContentTransitionScope<NavBackStackEntry>.enter(reduced: Boolean, forward: Boolean): EnterTransition =
    when {
        reduced -> EnterTransition.None
        involvesLiveCall() ->
            slideInHorizontally(tween(SHARED_AXIS_MS)) { width -> if (forward) width / 10 else -width / 10 } +
                fadeIn(tween(SHARED_AXIS_MS))
        else ->
            fadeIn(tween(FADE_THROUGH_IN_MS, delayMillis = FADE_THROUGH_OUT_MS)) +
                scaleIn(tween(FADE_THROUGH_IN_MS, delayMillis = FADE_THROUGH_OUT_MS), initialScale = 0.92f)
    }

private fun AnimatedContentTransitionScope<NavBackStackEntry>.exit(reduced: Boolean, forward: Boolean): ExitTransition =
    when {
        reduced -> ExitTransition.None
        involvesLiveCall() ->
            slideOutHorizontally(tween(SHARED_AXIS_MS)) { width -> if (forward) -width / 10 else width / 10 } +
                fadeOut(tween(SHARED_AXIS_MS / 2))
        else -> fadeOut(tween(FADE_THROUGH_OUT_MS))
    }

// ----- Navigation bar and rail -----

/** Material's navigation label role, with sentence-case tracking (labelMedium's is for uppercase section labels). */
private val NavLabel: TextStyle
    @Composable get() = MaterialTheme.typography.labelMedium.copy(letterSpacing = 0.01.em)

@Composable
private fun AppBar(destination: NavDestination?, open: (Any) -> Unit) {
    NavigationBar(
        containerColor = Color.Transparent,
        tonalElevation = 0.dp,
        windowInsets = NavigationBarDefaults.windowInsets,
    ) {
        val colors = NavigationBarItemDefaults.colors(
            selectedIconColor = OnHoldColors.Text,
            selectedTextColor = OnHoldColors.Text,
            indicatorColor = OnHoldColors.Panel3,
            unselectedIconColor = OnHoldColors.Text2,
            unselectedTextColor = OnHoldColors.Text2,
        )
        for (item in Destinations) {
            NavigationBarItem(
                selected = destination.isOn(item.route),
                onClick = { open(item.route) },
                icon = { Icon(item.icon, contentDescription = null) },
                label = { Text(stringResource(item.label), style = NavLabel) },
                alwaysShowLabel = true,
                colors = colors,
            )
        }
    }
}

@Composable
private fun AppRail(destination: NavDestination?, open: (Any) -> Unit) {
    NavigationRail(
        containerColor = Color.Transparent,
        windowInsets = WindowInsets.safeDrawing.only(WindowInsetsSides.Vertical + WindowInsetsSides.Start),
    ) {
        Spacer(Modifier.height(12.dp))
        val colors = NavigationRailItemDefaults.colors(
            selectedIconColor = OnHoldColors.Text,
            selectedTextColor = OnHoldColors.Text,
            indicatorColor = OnHoldColors.Panel3,
            unselectedIconColor = OnHoldColors.Text2,
            unselectedTextColor = OnHoldColors.Text2,
        )
        for (item in Destinations) {
            NavigationRailItem(
                selected = destination.isOn(item.route),
                onClick = { open(item.route) },
                icon = { Icon(item.icon, contentDescription = null) },
                label = { Text(stringResource(item.label), style = NavLabel) },
                alwaysShowLabel = true,
                colors = colors,
            )
        }
    }
}
