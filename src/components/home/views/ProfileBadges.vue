<template>
    <Badge variant="secondary" class="flex items-center gap-1" v-for="badge in visibleBadges" :key="badge">
        <TooltipProvider :delayDuration="300" :ignoreNonKeyboardFocus="true" v-if="badge === 'premium'">
            <Tooltip>
                <TooltipTrigger>
                    <IconDiamondFilled class="w-4 h-4 align-middle text-violet-400" />
                </TooltipTrigger>
                <TooltipContent>
                    <p>Argon Ultima</p>
                </TooltipContent>
            </Tooltip>
        </TooltipProvider>
        <TooltipProvider :delayDuration="300" :ignoreNonKeyboardFocus="true" v-if="badge === 'staff'">
            <Tooltip>
                <TooltipTrigger>
                    <IconCat class="w-4 h-4 align-middle" />
                </TooltipTrigger>
                <TooltipContent>
                    <p>Argon Staff</p>
                </TooltipContent>
            </Tooltip>
        </TooltipProvider>
        <TooltipProvider :delayDuration="300" :ignoreNonKeyboardFocus="true" v-if="badge == 'contributor'">
            <Tooltip>
                <TooltipTrigger>
                    <IconCpu class="w-4 h-4 align-middle" />
                </TooltipTrigger>
                <TooltipContent>
                    <p>Argon Contributor</p>
                </TooltipContent>
            </Tooltip>
        </TooltipProvider>
        <template v-if="badge == 'premium'">Argon Ultima</template>
        <template v-if="badge == 'staff'">Argon Staff</template>
        <template v-if="badge == 'contributor'">Argon Contributor</template>
    </Badge>
</template>
<script setup lang="ts">
import { Badge } from '@argon/ui/badge';
import { computed } from 'vue';
import { useFeatureFlags } from '@/store/features/featureFlagsStore';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@argon/ui/tooltip';
import { IconCat, IconCpu, IconDiamondFilled } from '@tabler/icons-vue';


const props = defineProps<{
    badges: string[],
}>()
const features = useFeatureFlags();
const visibleBadges = computed(() => props.badges.filter(badge => badge !== 'premium' || features.ultimaActive));
</script>
