'use client';

import { motion, AnimatePresence } from 'framer-motion';
import { useTranslations } from 'next-intl';
import {
    Music, Swords, Users, BookOpen, Pickaxe, Trophy,
    Play, ExternalLink,
} from 'lucide-react';
import { BATTLE_ARENA_REQUIRED_ADVANCEMENTS } from '@/lib/advancements/definitions';
import { useHomepageLogic } from '@/hooks/useHomepageLogic';
import Advancements from '@/components/rhythmia/Advancements';
import ProfileSetup from '@/components/profile/ProfileSetup';
import OnlineUsers from '@/components/profile/OnlineUsers';
import SkinCustomizer from '@/components/profile/SkinCustomizer';
import SkillTree from '@/components/profile/SkillTree';
import VanillaGame from '@/components/rhythmia/tetris';
import MultiplayerGame from '@/components/rhythmia/MultiplayerGame';
import AnimatedLogo from '@/components/rhythmia/AnimatedLogo';
import SkinAmbientEffects from '@/components/profile/SkinAmbientEffects';
import GlobalFooter from '@/components/layout/GlobalFooter';
import { useRouter } from '@/i18n/navigation';
import styles from './homepage.module.css';

const FEATURES = [
    { id: 'vanilla', icon: Music, action: 'vanilla' },
    { id: 'multiplayer', icon: Swords, action: 'multiplayer' },
    { id: 'arena', icon: Users, action: 'arena' },
    { id: 'stories', icon: BookOpen, action: 'stories' },
    { id: 'minecraft', icon: Pickaxe, action: 'minecraft-board' },
    { id: 'advancements', icon: Trophy, action: 'advancements' },
] as const;

export default function Homepage() {
    const {
        gameMode,
        isLoading,
        onlineUsers,
        showAdvancements, setShowAdvancements,
        showOnlineUsers, setShowOnlineUsers,
        showSkinCustomizer, setShowSkinCustomizer,
        showSkillTree, setShowSkillTree,
        showLogoAnimation,
        unlockedCount,
        isArenaLocked,
        handleFeatureClick,
        handleLogoComplete,
        showProfileSetup,
        launchGame,
        closeGame,
    } = useHomepageLogic();

    const t = useTranslations();
    const router = useRouter();

    // ---- Game full-screen views ----
    if (gameMode === 'vanilla') {
        return (
            <motion.div
                className={styles.gameContainer}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.3 }}
            >
                <VanillaGame onQuit={closeGame} />
            </motion.div>
        );
    }

    if (gameMode === 'multiplayer') {
        return (
            <motion.div
                className={styles.gameContainer}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.3 }}
            >
                <MultiplayerGame onQuit={closeGame} />
            </motion.div>
        );
    }

    // ---- Landing page ----
    return (
        <>
            {/* Cinematic logo animation overlay */}
            <AnimatePresence>
                {showLogoAnimation && (
                    <AnimatedLogo onComplete={handleLogoComplete} />
                )}
            </AnimatePresence>

            <div className={styles.page} data-ga-scroll="" data-ga-view={showProfileSetup ? 'setup' : isLoading ? 'loading' : 'home'}>
                <SkinAmbientEffects intensity="idle" />

                {/* Profile setup overlay */}
                <AnimatePresence>
                    {showProfileSetup && <ProfileSetup />}
                </AnimatePresence>

                {/* Loading overlay */}
                <AnimatePresence>
                    {isLoading && !showProfileSetup && (
                        <motion.div
                            className={styles.loadingOverlay}
                            initial={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            transition={{ duration: 0.4 }}
                        >
                            <div className={styles.loader} />
                            <div className={styles.loadingText}>{t('lobby.loading')}</div>
                        </motion.div>
                    )}
                </AnimatePresence>

                {/* Online users panel */}
                <AnimatePresence>
                    {showOnlineUsers && (
                        <OnlineUsers
                            users={onlineUsers}
                            onClose={() => setShowOnlineUsers(false)}
                        />
                    )}
                </AnimatePresence>

                {/* Advancements overlay */}
                <AnimatePresence>
                    {showAdvancements && (
                        <motion.div
                            className={styles.overlay}
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            transition={{ duration: 0.25 }}
                        >
                            <Advancements onClose={() => setShowAdvancements(false)} />
                        </motion.div>
                    )}
                </AnimatePresence>

                {/* Skin customizer panel */}
                <AnimatePresence>
                    {showSkinCustomizer && (
                        <SkinCustomizer onClose={() => setShowSkinCustomizer(false)} />
                    )}
                </AnimatePresence>

                {/* Skill tree panel */}
                <AnimatePresence>
                    {showSkillTree && (
                        <motion.div
                            className={styles.overlay}
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            transition={{ duration: 0.25 }}
                        >
                            <SkillTree onClose={() => setShowSkillTree(false)} />
                        </motion.div>
                    )}
                </AnimatePresence>

                {/* ---- Hero ---- */}
                <motion.section
                    className={styles.hero}
                    initial={{ opacity: 0, y: 30 }}
                    animate={{ opacity: isLoading ? 0 : 1, y: isLoading ? 30 : 0 }}
                    transition={{ duration: 0.7, delay: 0.2 }}
                >
                    <h1 className={styles.heroTitle}>
                        <span className={styles.heroAccent}>RHYTHMIA</span>
                    </h1>
                    <p className={styles.heroSubtitle}>
                        {t('home.hero.description')}
                    </p>
                    <div className={styles.heroCta}>
                        <button
                            data-ga-cta="hero_play"
                            className={styles.btnPrimary}
                            onClick={() => launchGame('vanilla')}
                        >
                            <Play size={18} />
                            {t('home.hero.play')}
                        </button>
                        <button
                            data-ga-cta="hero_wiki"
                            className={styles.btnSecondary}
                            onClick={() => router.push('/wiki')}
                        >
                            <ExternalLink size={16} />
                            {t('home.hero.wiki')}
                        </button>
                    </div>
                </motion.section>

                {/* ---- Features ---- */}
                <motion.section
                    className={styles.features}
                    initial={{ opacity: 0, y: 40 }}
                    animate={{ opacity: isLoading ? 0 : 1, y: isLoading ? 40 : 0 }}
                    transition={{ duration: 0.7, delay: 0.35 }}
                >
                    <div className={styles.featuresHeader}>
                        <h2 className={styles.featuresTitle}>{t('home.features.title')}</h2>
                        <p className={styles.featuresSubtitle}>{t('home.features.subtitle')}</p>
                    </div>

                    <div className={styles.featureGrid}>
                        {FEATURES.map((feature) => {
                            const Icon = feature.icon;
                            const isLocked = feature.id === 'multiplayer' && isArenaLocked;

                            return (
                                <motion.div
                                    key={feature.id}
                                    data-ga-cta={isLocked ? undefined : `home_${feature.id}`}
                                    className={`${styles.featureCard} ${isLocked ? styles.featureCardLocked : ''}`}
                                    onClick={() => !isLocked && handleFeatureClick(feature.action)}
                                    whileHover={isLocked ? {} : { scale: 1.01 }}
                                    whileTap={isLocked ? {} : { scale: 0.98 }}
                                >
                                    <div className={styles.featureIcon}>
                                        <Icon size={24} />
                                    </div>
                                    {feature.id === 'arena' && (
                                        <span className={styles.featureBadge}>9P</span>
                                    )}
                                    <div className={styles.featureTitle}>
                                        {t(`home.features.${feature.id}.title`)}
                                    </div>
                                    <div className={styles.featureDesc}>
                                        {t(`home.features.${feature.id}.description`)}
                                    </div>
                                    {isLocked && (
                                        <div className={styles.featureDesc} style={{ fontStyle: 'italic', fontSize: '0.75rem' }}>
                                            {t('advancements.lockMessage', { current: unlockedCount, required: BATTLE_ARENA_REQUIRED_ADVANCEMENTS })}
                                        </div>
                                    )}
                                </motion.div>
                            );
                        })}
                    </div>
                </motion.section>

                {/* The fixed landing page owns scrolling, including the footer. */}
                <GlobalFooter />
            </div>
        </>
    );
}
