import type { RouteObject } from 'react-router'
import { Shell } from './components/Shell'
import { About } from './pages/About'
import { Ask } from './pages/Ask'
import { Discover } from './pages/Discover'
import { Home } from './pages/Home'
import { NotFound } from './pages/NotFound'
import { PlaceDetail } from './pages/PlaceDetail'
import { Plan } from './pages/Plan'
import { Privacy } from './pages/Privacy'
import { Saved, SavedPlanPage } from './pages/Saved'
import { SharedPlanPage } from './pages/SharedPlan'
import { Story } from './pages/Story'
import { StoryChapter } from './pages/StoryChapter'

export const routes: RouteObject[] = [
  {
    path: '/',
    Component: Shell,
    children: [
      { index: true, Component: Home },
      { path: 'discover', Component: Discover },
      { path: 'places/:id', Component: PlaceDetail },
      { path: 'plan', Component: Plan },
      { path: 'ask', Component: Ask },
      { path: 'story', Component: Story },
      { path: 'story/:chapterId', Component: StoryChapter },
      { path: 'saved', Component: Saved },
      { path: 'saved/:id', Component: SavedPlanPage },
      { path: 'share', Component: SharedPlanPage },
      { path: 'about', Component: About },
      { path: 'privacy', Component: Privacy },
      { path: '*', Component: NotFound },
    ],
  },
]
