import { CityScreen } from './ui/CityScreen';
import { Landing } from './ui/Landing';
import { useRoute } from './ui/useRoute';

export function App() {
  const [route, go] = useRoute();
  if (!route.user) {
    return (
      <Landing
        onSubmit={(user) => go({ user, forks: false, sample: false, weather: null })}
        onSample={(user) => go({ user, forks: false, sample: true, weather: null })}
      />
    );
  }
  // Key on the user so switching accounts remounts the screen and its canvas cleanly.
  return <CityScreen key={route.user} route={{ ...route, user: route.user }} go={go} />;
}
