/** Project folders: the roots the Projects view looks into, what was found, adding and removing. */

import { api } from '../../api.ts';
import { useAppData } from '../../data.tsx';
import { Icon } from '../ui/Icon.tsx';
import { rootStatus, suggestionLabel, withRoot } from '../../lib/settingsFolders.ts';
import { Section, type SectionProps } from './shared.tsx';

export function FoldersSection({ settings, apply }: SectionProps): React.JSX.Element {
  const { repo, navigate } = useAppData();
  const roots = settings.repositories.roots;

  const save = (next: string[]): void => void apply({ ...settings, repositories: { ...settings.repositories, roots: next } });

  const add = (path: string): void => {
    const next = withRoot(roots, path);
    if (next !== null) save(next);
  };

  const pick = (): void => {
    void api.pickFolder().then((path) => {
      if (path !== null) add(path);
    });
  };

  return (
    <Section id="folders" title="Project folders" lead="The development folders whose projects the Projects view lists.">
      {roots.length > 0 && (
        <ul className="st-roots">
          {roots.map((root) => {
            const status = rootStatus(root, repo);
            return (
              <li className="st-root" key={root}>
                <span className="st-root-icon">
                  <Icon name="folder" size={16} />
                </span>
                <div className="st-root-text">
                  <div className="st-root-path mono ellipsis" title={root}>
                    {root}
                  </div>
                  <div className={`st-root-status${status.tone === 'warn' ? ' st-bad' : ''}`} title={status.text}>
                    {status.text}
                  </div>
                </div>
                <button type="button" className="btn small" onClick={() => save(roots.filter((entry) => entry !== root))}>
                  Remove
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {roots.length === 0 && (
        <div className="st-suggest">
          <div className="st-suggest-lead">
            No folder yet. {repo.suggestions.length > 0 ? 'Folders your open projects live in:' : 'Add the folder your projects live in.'}
          </div>
          {repo.suggestions.length > 0 && (
            <div className="st-suggest-list">
              {repo.suggestions.map((suggestion) => (
                <button type="button" className="btn st-suggestion" key={suggestion.path} onClick={() => add(suggestion.path)}>
                  <Icon name="plus" size={14} />
                  <span className="ellipsis mono">{suggestionLabel(suggestion)}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      <div className="st-folders-foot">
        <button type="button" className="btn" onClick={pick}>
          <Icon name="plus" size={14} />
          Add folder...
        </button>
        <button type="button" className="st-link" onClick={() => navigate({ tab: 'projects' })}>
          Show projects
          <Icon name="chevron-right" size={14} />
        </button>
      </div>
      <p className="st-note">
        A folder inside a root counts as a project when it has a <span className="mono">.git</span> or an ai-scrum
        profile. One level of group folders is looked into.
      </p>
    </Section>
  );
}
