(function () {
  const config = window.SUPABASE_CONFIG;
  const page = document.body.dataset.page || 'home';
  const communityStatus = document.querySelector('#community-status');
  const accountStatus = document.querySelector('#account-status');
  const adminStatus = document.querySelector('#admin-status');

  function showMessage(element, message, isError) {
    if (!element) return;
    element.textContent = message;
    element.classList.toggle('is-error', Boolean(isError));
  }

  function errorMessage(error) {
    return error && error.message ? error.message : 'Something went wrong. Please try again.';
  }

  if (!window.supabase || !window.supabase.createClient ||
      !config || !config.url || config.url.indexOf('YOUR-PROJECT') !== -1 ||
      !config.anonKey || config.anonKey.indexOf('YOUR_SUPABASE') !== -1) {
    showMessage(communityStatus, 'Church news will appear here once the site administrator connects the Supabase project.', false);
    showMessage(accountStatus, 'Member accounts are not connected yet. The site administrator needs to complete the Supabase setup.', false);
    showMessage(adminStatus, 'The Supabase project has not been configured yet. Ask the site administrator to complete the setup.', false);
    const adminSignInForm = document.querySelector('#admin-sign-in-form');
    if (adminSignInForm) adminSignInForm.hidden = true;
    return;
  }

  const client = window.supabase.createClient(config.url, config.anonKey);

  function formatDate(value) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    return new Intl.DateTimeFormat('en-NG', {
      dateStyle: 'medium',
      timeStyle: 'short'
    }).format(date);
  }

  function createTextElement(tagName, className, text) {
    const element = document.createElement(tagName);
    if (className) element.className = className;
    element.textContent = text;
    return element;
  }

  function getSafeNewsImageUrl(value) {
    try {
      const imageUrl = new URL(value);
      const projectUrl = new URL(config.url);
      if (imageUrl.protocol !== 'https:' ||
          imageUrl.origin !== projectUrl.origin ||
          imageUrl.pathname.indexOf('/storage/v1/object/public/church-news/') !== 0) {
        return '';
      }
      return imageUrl.href;
    } catch (error) {
      return '';
    }
  }

  async function loadNewsFeed() {
    if (!communityStatus) return;
    showMessage(communityStatus, 'Loading the latest church news…', false);
    const { data: userData, error: userError } = await client.auth.getUser();
    if (userError) throw userError;

    const { data: posts, error } = await client
      .from('posts')
      .select('id,title,body,image_url,created_at,author_name,comments(id,body,created_at,author_name)')
      .order('created_at', { ascending: false })
      .limit(30);
    if (error) throw error;
    const { data: likeCounts, error: likesError } = await client.rpc('get_post_like_counts');
    if (likesError) throw likesError;
    const likesByPost = new Map((likeCounts || []).map(function (item) {
      return [item.post_id, item];
    }));

    const feed = document.querySelector('#news-feed');
    feed.replaceChildren();
    if (!posts || posts.length === 0) {
      showMessage(communityStatus, 'No church news has been published yet. Please check back soon.', false);
      return;
    }

    showMessage(communityStatus, '', false);
    posts.forEach(function (post) {
      const article = document.createElement('article');
      article.className = 'news-card';

      const imageUrl = getSafeNewsImageUrl(post.image_url || '');
      if (imageUrl) {
        const image = document.createElement('img');
        image.className = 'news-image';
        image.src = imageUrl;
        image.alt = post.title ? 'Photo for ' + post.title : 'Church news photo';
        image.loading = 'lazy';
        article.append(image);
      }

      const content = document.createElement('div');
      content.className = 'news-content';
      content.append(createTextElement('h3', 'news-title', post.title));
      content.append(createTextElement('p', 'news-body', post.body));
      const metadata = [post.author_name || 'AGoyodistrict', formatDate(post.created_at)].filter(Boolean).join(' · ');
      content.append(createTextElement('p', 'news-meta', metadata));

      const likeStats = likesByPost.get(post.id) || { like_count: 0, liked_by_me: false };
      const likedByUser = Boolean(userData.user && likeStats.liked_by_me);
      const likeButton = document.createElement('button');
      likeButton.type = 'button';
      likeButton.className = likedByUser ? 'news-action is-liked' : 'news-action';
      likeButton.setAttribute('aria-pressed', String(likedByUser));
      likeButton.textContent = (likedByUser ? '♥ Liked' : '♡ Like') + ' · ' + likeStats.like_count;
      likeButton.addEventListener('click', async function () {
        if (!userData.user) {
          window.location.href = 'account.html';
          return;
        }
        likeButton.disabled = true;
        try {
          const result = likedByUser
            ? await client.from('likes').delete().eq('post_id', post.id).eq('user_id', userData.user.id)
            : await client.from('likes').insert({ post_id: post.id, user_id: userData.user.id });
          if (result.error) throw result.error;
          await loadNewsFeed();
        } catch (error) {
          showMessage(communityStatus, 'Could not update your like: ' + errorMessage(error), true);
          likeButton.disabled = false;
        }
      });

      const comments = post.comments || [];
      const conversation = document.createElement('div');
      conversation.className = 'news-conversation';
      conversation.append(createTextElement('h4', 'conversation-heading', 'Conversation · ' + comments.length));
      if (comments.length) {
        const commentList = document.createElement('ul');
        commentList.className = 'comment-list';
        comments.slice().sort(function (first, second) {
          return new Date(first.created_at).getTime() - new Date(second.created_at).getTime();
        }).forEach(function (comment) {
          const item = document.createElement('li');
          item.append(createTextElement('strong', 'comment-author', comment.author_name || 'Church member'));
          item.append(createTextElement('p', 'comment-body', comment.body));
          const time = formatDate(comment.created_at);
          if (time) item.append(createTextElement('time', 'comment-time', time));
          commentList.append(item);
        });
        conversation.append(commentList);
      }

      if (userData.user) {
        const commentForm = document.createElement('form');
        commentForm.className = 'comment-form';
        const commentInput = document.createElement('textarea');
        commentInput.className = 'form-control';
        commentInput.name = 'comment';
        commentInput.rows = 2;
        commentInput.maxLength = 1000;
        commentInput.placeholder = 'Write a thoughtful comment…';
        commentInput.setAttribute('aria-label', 'Write a comment');
        commentInput.required = true;
        const commentButton = document.createElement('button');
        commentButton.className = 'btn-gold';
        commentButton.type = 'submit';
        commentButton.textContent = 'Comment';
        commentForm.append(commentInput, commentButton);
        commentForm.addEventListener('submit', async function (event) {
          event.preventDefault();
          commentButton.disabled = true;
          const { error: insertError } = await client.from('comments').insert({
            post_id: post.id,
            author_id: userData.user.id,
            body: commentInput.value.trim()
          });
          if (insertError) {
            showMessage(communityStatus, 'Could not post your comment: ' + errorMessage(insertError), true);
            commentButton.disabled = false;
            return;
          }
          await loadNewsFeed();
        });
        conversation.append(commentForm);
      } else {
        const signInLink = document.createElement('a');
        signInLink.className = 'text-link';
        signInLink.href = 'account.html';
        signInLink.textContent = 'Sign in to comment';
        conversation.append(signInLink);
      }

      content.append(likeButton, conversation);
      article.append(content);
      feed.append(article);
    });
  }

  if (document.querySelector('#news-feed')) {
    loadNewsFeed().catch(function (error) {
      showMessage(communityStatus, 'Could not load church news: ' + errorMessage(error), true);
    });
  }

  if (page === 'account') {
    const accountForms = document.querySelector('#account-forms');
    const memberSession = document.querySelector('#member-session');
    const memberEmail = document.querySelector('#member-email');
    const adminShortcut = document.querySelector('#admin-shortcut');
    const signInForm = document.querySelector('#sign-in-form');
    const signUpForm = document.querySelector('#sign-up-form');

    async function updateAccountView(user) {
      accountForms.hidden = Boolean(user);
      memberSession.hidden = !user;
      if (!user) return;
      memberEmail.textContent = user.email || 'your account';
      const { data, error } = await client.from('profiles').select('role').eq('id', user.id).maybeSingle();
      if (error) {
        showMessage(accountStatus, 'Your account is signed in, but its profile could not be loaded: ' + errorMessage(error), true);
        return;
      }
      adminShortcut.hidden = !data || data.role !== 'admin';
      showMessage(accountStatus, '', false);
    }

    signInForm.addEventListener('submit', async function (event) {
      event.preventDefault();
      const formData = new FormData(signInForm);
      showMessage(accountStatus, 'Signing in…', false);
      const { data, error } = await client.auth.signInWithPassword({
        email: String(formData.get('email')).trim(),
        password: String(formData.get('password'))
      });
      if (error) {
        showMessage(accountStatus, 'Could not sign in: ' + errorMessage(error), true);
        return;
      }
      await updateAccountView(data.user);
    });

    signUpForm.addEventListener('submit', async function (event) {
      event.preventDefault();
      const formData = new FormData(signUpForm);
      const fullName = String(formData.get('name')).trim();
      if (fullName.length < 2) {
        showMessage(accountStatus, 'Please enter your name.', true);
        return;
      }
      showMessage(accountStatus, 'Creating your account…', false);
      const { data, error } = await client.auth.signUp({
        email: String(formData.get('email')).trim(),
        password: String(formData.get('password')),
        options: { data: { full_name: fullName } }
      });
      if (error) {
        showMessage(accountStatus, 'Could not create your account: ' + errorMessage(error), true);
        return;
      }
      signUpForm.reset();
      if (data.user && data.session) {
        await updateAccountView(data.user);
      } else {
        showMessage(accountStatus, 'Registration started. Check your email for a confirmation link, then sign in here.', false);
      }
    });

    document.querySelector('#sign-out-button').addEventListener('click', async function () {
      const { error } = await client.auth.signOut();
      if (error) {
        showMessage(accountStatus, 'Could not sign out: ' + errorMessage(error), true);
        return;
      }
      await updateAccountView(null);
      showMessage(accountStatus, 'You have signed out.', false);
    });

    client.auth.getSession().then(function (result) {
      if (result.error) throw result.error;
      return updateAccountView(result.data.session ? result.data.session.user : null);
    }).catch(function (error) {
      showMessage(accountStatus, 'Could not check your account: ' + errorMessage(error), true);
    });
  }

  if (page === 'admin') {
    const loginForm = document.querySelector('#admin-sign-in-form');
    const publishForm = document.querySelector('#publish-form');
    let activeAdmin = null;

    function showAdminLogin() {
      activeAdmin = null;
      loginForm.hidden = false;
      publishForm.hidden = true;
    }

    async function checkAdminAccess(user) {
      if (!user) {
        showAdminLogin();
        showMessage(adminStatus, 'Sign in with an authorised church administrator account.', false);
        return false;
      }
      const { data, error } = await client.from('profiles').select('role').eq('id', user.id).maybeSingle();
      if (error) {
        showMessage(adminStatus, 'Could not verify administrator access: ' + errorMessage(error), true);
        return false;
      }
      if (!data || data.role !== 'admin') {
        await client.auth.signOut();
        showAdminLogin();
        showMessage(adminStatus, 'This account does not have administrator access. Contact the church site administrator.', true);
        return false;
      }
      activeAdmin = user;
      loginForm.hidden = true;
      publishForm.hidden = false;
      showMessage(adminStatus, 'Signed in as ' + (user.email || 'church administrator') + '.', false);
      return true;
    }

    loginForm.addEventListener('submit', async function (event) {
      event.preventDefault();
      const formData = new FormData(loginForm);
      showMessage(adminStatus, 'Signing in…', false);
      const { data, error } = await client.auth.signInWithPassword({
        email: String(formData.get('email')).trim(),
        password: String(formData.get('password'))
      });
      if (error) {
        showAdminLogin();
        showMessage(adminStatus, 'Could not sign in: ' + errorMessage(error), true);
        return;
      }
      await checkAdminAccess(data.user);
    });

    publishForm.addEventListener('submit', async function (event) {
      event.preventDefault();
      const formData = new FormData(publishForm);
      const title = String(formData.get('title')).trim();
      const body = String(formData.get('body')).trim();
      const image = formData.get('image');
      if (!activeAdmin) {
        showMessage(adminStatus, 'Sign in with an authorised administrator account before publishing.', true);
        return;
      }
      if (!title || !body) {
        showMessage(adminStatus, 'Add a headline and news text before publishing.', true);
        return;
      }
      if (image && image.size) {
        const acceptedTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
        if (acceptedTypes.indexOf(image.type) === -1) {
          showMessage(adminStatus, 'Choose a JPEG, PNG, WebP or GIF image.', true);
          return;
        }
        if (image.size > 5 * 1024 * 1024) {
          showMessage(adminStatus, 'The image must be no larger than 5 MB.', true);
          return;
        }
      }

      showMessage(adminStatus, 'Publishing your update…', false);
      let uploadedPath = '';
      try {
        let imageUrl = null;
        if (image && image.size) {
          const extensionByType = {
            'image/jpeg': 'jpg',
            'image/png': 'png',
            'image/webp': 'webp',
            'image/gif': 'gif'
          };
          uploadedPath = activeAdmin.id + '/' + Date.now() + '-' + Math.random().toString(36).slice(2) + '.' + extensionByType[image.type];
          const { error: uploadError } = await client.storage
            .from('church-news')
            .upload(uploadedPath, image, { cacheControl: '3600', upsert: false, contentType: image.type });
          if (uploadError) throw uploadError;
          imageUrl = client.storage.from('church-news').getPublicUrl(uploadedPath).data.publicUrl;
        }

        const { error: insertError } = await client.from('posts').insert({
          title: title,
          body: body,
          image_url: imageUrl,
          author_id: activeAdmin.id
        });
        if (insertError) {
          if (uploadedPath) {
            const { error: cleanupError } = await client.storage.from('church-news').remove([uploadedPath]);
            if (cleanupError) {
              throw new Error(insertError.message + ' The image upload could not be cleaned up: ' + cleanupError.message);
            }
          }
          throw insertError;
        }
        publishForm.reset();
        showMessage(adminStatus, 'Your update is live on the church news feed.', false);
      } catch (error) {
        showMessage(adminStatus, 'Could not publish the update: ' + errorMessage(error), true);
      }
    });

    document.querySelector('#admin-sign-out').addEventListener('click', async function () {
      const { error } = await client.auth.signOut();
      if (error) {
        showMessage(adminStatus, 'Could not sign out: ' + errorMessage(error), true);
        return;
      }
      showAdminLogin();
      showMessage(adminStatus, 'You have signed out.', false);
    });

    client.auth.getSession().then(async function (result) {
      if (result.error) throw result.error;
      await checkAdminAccess(result.data.session ? result.data.session.user : null);
    }).catch(function (error) {
      showAdminLogin();
      showMessage(adminStatus, 'Could not check administrator access: ' + errorMessage(error), true);
    });
  }
}());
