<script lang="ts">
	import { base } from '$app/paths';
	import { page } from '$app/stores';
	import { afterNavigate } from '$app/navigation';
	import '../app.css';
	import '../custom.css';
	let { data, children } = $props();

    let displayName = $derived(data.user?.displayName || "Utente");
    // route.id is independent of the Home Assistant Ingress prefix, unlike url.pathname
    let routeId = $derived($page.route.id ?? '');
    let isLoginPage = $derived(routeId.startsWith('/login'));

    type NavLink = { href: string; label: string; icon: string; exact?: boolean };
    const mainLinks: NavLink[] = [
        { href: '/', label: 'Dashboard', icon: 'fa-home', exact: true },
        { href: '/reports', label: 'Report', icon: 'fa-chart-bar' },
        { href: '/import', label: 'Importa', icon: 'fa-file-import' },
        { href: '/settings/budgets', label: 'Budget', icon: 'fa-bullseye' },
        { href: '/goals', label: 'Obiettivi', icon: 'fa-piggy-bank' },
        { href: '/deadlines', label: 'Scadenze', icon: 'fa-calendar-check' },
        { href: '/wealth', label: 'Patrimonio', icon: 'fa-landmark' }
    ];
    let settingsLinks: NavLink[] = $derived([
        { href: '/settings/categories', label: 'Categorie e conti', icon: 'fa-tags' },
        { href: '/settings/rules', label: 'Regole', icon: 'fa-magic' },
        { href: '/settings/recurring', label: 'Ricorrenti', icon: 'fa-sync-alt' },
        { href: '/settings/users', label: 'Famiglia', icon: 'fa-users' },
        { href: '/settings/mfa', label: 'MFA', icon: 'fa-shield-alt' },
        ...(data.user?.role === 'admin' ? [
            { href: '/settings/backup', label: 'Dati e backup', icon: 'fa-archive' },
            { href: '/settings/bank', label: 'Banche', icon: 'fa-university' },
            { href: '/settings/audit', label: 'Registro', icon: 'fa-clipboard-list' }
        ] : [])
    ]);
    const isActive = (l: NavLink) => (l.exact ? routeId === l.href : routeId.startsWith(l.href));

    // The settings menu closes after choosing a page, and when clicking elsewhere
    let moreMenu: HTMLDetailsElement | undefined = $state();
    afterNavigate(() => { if (moreMenu) moreMenu.open = false; });
    function closeMenuOutside(e: MouseEvent) {
        if (moreMenu?.open && !moreMenu.contains(e.target as Node)) moreMenu.open = false;
    }

    import { onMount } from 'svelte';
    let isDarkTheme = $state(true);

    onMount(() => {
        const stored = localStorage.getItem('casadash_theme');
        if (stored === 'light' || (!stored && window.matchMedia('(prefers-color-scheme: light)').matches)) {
            isDarkTheme = false;
        } else {
            isDarkTheme = true;
        }
        document.documentElement.setAttribute('data-theme', isDarkTheme ? 'dark' : 'light');
    });

    function toggleTheme() {
        isDarkTheme = !isDarkTheme;
        const newTheme = isDarkTheme ? 'dark' : 'light';
        document.documentElement.setAttribute('data-theme', newTheme);
        localStorage.setItem('casadash_theme', newTheme);
    }
</script>

<svelte:head>
    <title>CasaDash — Gestione Finanziaria Familiare</title>
    <link href="https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700&display=swap" rel="stylesheet">
    <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.0.0-beta3/css/all.min.css">
</svelte:head>

<svelte:window onclick={closeMenuOutside} onkeydown={(e) => { if (e.key === 'Escape' && moreMenu) moreMenu.open = false; }} />

<div class="app-wrapper">
    <!-- Top Navigation -->
    {#if !isLoginPage}
    <nav class="top-nav">
        <div class="nav-left">
            <i class="fas fa-wallet nav-logo-icon"></i>
            <span class="nav-brand">CasaDash</span>
        </div>
        <div class="nav-center">
            {#each mainLinks as l}
                <a href="{base}{l.href}" class="nav-link {isActive(l) ? 'active' : ''}" title={l.label}>
                    <i class="fas {l.icon}"></i> <span>{l.label}</span>
                </a>
            {/each}
            <!-- Configuration and administration pages: grouped so the bar fits on any screen -->
            <details class="nav-more" bind:this={moreMenu}>
                <summary class="nav-link {settingsLinks.some(isActive) ? 'active' : ''}" title="Impostazioni">
                    <i class="fas fa-cog"></i> <span>Impostazioni</span> <i class="fas fa-chevron-down nav-caret"></i>
                </summary>
                <div class="nav-menu">
                    {#each settingsLinks as l}
                        <a href="{base}{l.href}" class="nav-menu-link {isActive(l) ? 'active' : ''}"><i class="fas {l.icon}"></i> {l.label}</a>
                    {/each}
                </div>
            </details>
        </div>
        <div class="nav-right" style="display:flex; align-items:center; gap:5px;">
            <button class="nav-link" onclick={() => window.location.reload()} style="background:none; border:none; cursor:pointer;" title="Ricarica Pagina">
                <i class="fas fa-redo-alt"></i>
            </button>
            <button class="nav-link" onclick={toggleTheme} style="background:none; border:none; cursor:pointer;" title="Cambia Tema">
                {#if isDarkTheme}
                    <i class="fas fa-sun"></i>
                {:else}
                    <i class="fas fa-moon"></i>
                {/if}
            </button>
            <a href="{base}/settings/profile" class="nav-user" style="text-decoration:none; color:inherit; display:flex; align-items:center; border:1px solid transparent; padding:5px 10px; border-radius:12px; transition:0.2s;" title="Il tuo Profilo">
                <i class="fas fa-user-circle" style="font-size:1.1rem;"></i>
                <span class="nav-user-name" style="margin-left:6px; font-weight:500;">{displayName}</span>
            </a>
            <form method="POST" action="{base}/login?/logout" style="margin:0;">
                <button type="submit" class="nav-logout" title="Esci" style="background:none;border:none;cursor:pointer;">
                    <i class="fas fa-sign-out-alt"></i>
                </button>
            </form>
        </div>
    </nav>
    {/if}

    {@render children()}
</div>
